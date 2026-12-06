"""Local-only data service for ARTHIQ DevWatch."""
from __future__ import annotations

import argparse
import datetime as dt
import http.cookies
import http.server
import json
import logging
import os
from pathlib import Path
import re
import secrets
import shutil
import sqlite3
import subprocess
import sys
import threading
import time
from contextlib import contextmanager
from urllib.parse import urlsplit

APP = Path(__file__).resolve().parent
ROOT = APP.parent
STATIC = APP / "static"
DB = APP / ".runtime" / "watch.sqlite3"
POLL_SECONDS = 2.5
REMOTE_POLL_SECONDS = 20
SKIP_DIRS = {".git", ".expo", ".gradle", ".kotlin", ".cxx", "node_modules", "venv", ".venv", "__pycache__", "build", ".runtime", ".dev-watch-build"}
SENSITIVE_SUFFIXES = {".env", ".pem", ".key", ".p12", ".pfx"}
PORT = 18765
SERVICE = None


def stamp():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")


def skip_file(name):
    low = name.lower()
    return low == ".env" or low.startswith(".env.") or Path(low).suffix in SENSITIVE_SUFFIXES or low in {"id_rsa", "id_ed25519", "credentials.json"}


def scan(root):
    result = {}
    for current, folders, files in os.walk(root, topdown=True, followlinks=False):
        parent = Path(current)
        folders[:] = [name for name in folders if name not in SKIP_DIRS and not (parent / name).is_symlink() and not getattr(os.path, "isjunction", lambda _: False)(str(parent / name))]
        for name in files:
            path = parent / name
            if skip_file(name):
                continue
            try:
                info = path.stat(follow_symlinks=False)
                if path.is_file():
                    result[path.relative_to(root).as_posix()] = (info.st_size, info.st_mtime_ns)
            except (OSError, ValueError):
                continue
    return result


class Store:
    def __init__(self, path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.lock = threading.Lock()
        with self.connect() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, kind TEXT, path TEXT, at TEXT);
                CREATE INDEX IF NOT EXISTS events_at ON events(at);
                CREATE TABLE IF NOT EXISTS git_events(id INTEGER PRIMARY KEY, event_key TEXT UNIQUE, kind TEXT, path TEXT, at TEXT);
                CREATE INDEX IF NOT EXISTS git_events_at ON git_events(at);
                CREATE TABLE IF NOT EXISTS git_observations(key TEXT PRIMARY KEY, value TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS seen_commits(sha TEXT PRIMARY KEY);
                CREATE TABLE IF NOT EXISTS remote_refs(remote TEXT, ref TEXT, sha TEXT, PRIMARY KEY(remote,ref));
                CREATE TABLE IF NOT EXISTS remote_baselines(remote TEXT PRIMARY KEY);
                CREATE TABLE IF NOT EXISTS checks(id INTEGER PRIMARY KEY, suite TEXT, status TEXT, started TEXT, finished TEXT, seconds REAL, code INTEGER, output TEXT);
                CREATE INDEX IF NOT EXISTS checks_suite ON checks(suite,id);
            """)

    @contextmanager
    def connect(self):
        db = sqlite3.connect(self.path, timeout=10)
        db.row_factory = sqlite3.Row
        try:
            yield db
            db.commit()
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    def events(self, items=None):
        if items:
            now = stamp()
            with self.lock, self.connect() as db:
                db.executemany("INSERT INTO events(kind,path,at) VALUES(?,?,?)", [(kind,path[:400],now) for kind,path in items])
                db.execute("DELETE FROM events WHERE id NOT IN (SELECT id FROM events ORDER BY id DESC LIMIT 1500)")
        with self.connect() as db:
            return [dict(row) for row in db.execute("SELECT kind,path,at FROM events ORDER BY id DESC LIMIT 80").fetchall()]

    def event_history(self):
        with self.connect() as db:
            rows = db.execute("SELECT at FROM events").fetchall()
        result = {}
        for row in rows:
            try:
                day = dt.datetime.fromisoformat(row["at"]).astimezone().date().isoformat()
                result[day] = result.get(day, 0) + 1
            except ValueError:
                continue
        return result

    def git_events(self):
        with self.connect() as db:
            return [dict(row) for row in db.execute("SELECT kind,path,at FROM git_events ORDER BY id DESC LIMIT 80").fetchall()]

    def observe_local_git(self, info, at=None):
        at = at or stamp()
        staged = {
            path: state
            for path, state in info["staged_paths"].items()
        }
        staged_json = json.dumps(staged, sort_keys=True)
        events = []
        with self.lock, self.connect() as db:
            for key, value in (("branch", info["branch"]), ("staged", staged_json)):
                prior = db.execute("SELECT value FROM git_observations WHERE key=?", (key,)).fetchone()
                if prior is None:
                    db.execute("INSERT INTO git_observations(key,value) VALUES(?,?)", (key,value))
                elif prior["value"] != value:
                    if key == "branch":
                        events.append(("branch_changed", f'{prior["value"]} -> {value}', at))
                    else:
                        previous = json.loads(prior["value"])
                        for path, state in staged.items():
                            if path not in previous:
                                events.append(("file_staged", path, at))
                            elif previous[path] != state:
                                events.append(("staged_status_changed", path, at))
                        for path in previous:
                            if path not in staged:
                                events.append(("staged_state_cleared", path, at))
                    db.execute("UPDATE git_observations SET value=? WHERE key=?", (value,key))

            baseline = db.execute("SELECT value FROM git_observations WHERE key='commit_baseline'").fetchone()
            for commit in info["commits"]:
                sha = commit["hash"]
                inserted = db.execute("INSERT OR IGNORE INTO seen_commits(sha) VALUES(?)", (sha,)).rowcount
                if baseline and inserted:
                    events.append(("commit_observed", f'{sha} / {commit["subject"]}', at))
            if baseline is None:
                db.execute("INSERT INTO git_observations(key,value) VALUES('commit_baseline','1')")

            for kind, path, when in events:
                event_key = secrets.token_hex(16)
                db.execute("INSERT OR IGNORE INTO git_events(event_key,kind,path,at) VALUES(?,?,?,?)",
                           (event_key,kind,path[:400],when))
            db.execute("DELETE FROM git_events WHERE id NOT IN (SELECT id FROM git_events ORDER BY id DESC LIMIT 1500)")
        return events

    def remote_history(self):
        with self.connect() as db:
            rows = db.execute("SELECT substr(at,1,10) AS day,count(*) AS n FROM git_events WHERE kind LIKE 'remote_ref_%' GROUP BY day ORDER BY day").fetchall()
        return {row["day"]: row["n"] for row in rows}

    def observe_remote_refs(self, remote, host, refs, at=None):
        at = at or stamp()
        events = []
        with self.lock, self.connect() as db:
            prior = {row["ref"]: row["sha"] for row in db.execute("SELECT ref,sha FROM remote_refs WHERE remote=?", (remote,)).fetchall()}
            baseline = db.execute("SELECT 1 FROM remote_baselines WHERE remote=?", (remote,)).fetchone() is not None
            if baseline:
                for ref, sha in refs.items():
                    old = prior.get(ref)
                    if old != sha:
                        kind = "remote_ref_created" if old is None else "remote_ref_updated"
                        events.append((kind, f"{remote} / {host} / {ref} / {sha[:12]}"))
                for ref, old in prior.items():
                    if ref not in refs:
                        events.append(("remote_ref_removed", f"{remote} / {host} / {ref} / {old[:12]}"))
            else:
                db.execute("INSERT OR IGNORE INTO remote_baselines(remote) VALUES(?)", (remote,))
            db.execute("DELETE FROM remote_refs WHERE remote=?", (remote,))
            db.executemany("INSERT INTO remote_refs(remote,ref,sha) VALUES(?,?,?)", [(remote, ref, sha) for ref, sha in refs.items()])
            for kind, path in events:
                db.execute("INSERT INTO git_events(event_key,kind,path,at) VALUES(?,?,?,?)",
                           (secrets.token_hex(16), kind, path[:400], at))
            db.execute("DELETE FROM git_events WHERE id NOT IN (SELECT id FROM git_events ORDER BY id DESC LIMIT 1500)")
        return events

    def latest_checks(self):
        with self.connect() as db:
            rows = db.execute("SELECT c.* FROM checks c JOIN (SELECT suite,max(id) id FROM checks GROUP BY suite) x ON c.id=x.id").fetchall()
        return {row["suite"]: dict(row) for row in rows}

    def start_check(self, suite, started):
        with self.lock, self.connect() as db:
            cursor = db.execute(
                "INSERT INTO checks(suite,status,started,finished,seconds,code,output) VALUES(?,?,?,?,?,?,?)",
                (suite,"running",started,None,0,None,"Check started; result pending."),
            )
            return cursor.lastrowid

    def finish_check(self, check_id, status, seconds, code, output):
        clean = re.sub(r"(?i)\b(token|secret|password|api[_-]?key)\b\s*[:=]\s*[^\s,;]+", r"\1=[redacted]", output or "")[-3500:]
        with self.lock, self.connect() as db:
            db.execute(
                "UPDATE checks SET status=?,finished=?,seconds=?,code=?,output=? WHERE id=?",
                (status,stamp(),round(seconds,2),code,clean,check_id),
            )

    def interrupt_running_checks(self):
        with self.lock, self.connect() as db:
            db.execute(
                "UPDATE checks SET status='interrupted',finished=?,output='PortWatch restarted before a result was recorded.' WHERE status='running'",
                (stamp(),),
            )


class Watcher:
    def __init__(self, root, store):
        self.root, self.store = root, store
        self.started = stamp()
        self._files = scan(root)
        self._lock = threading.Lock()
        self._stop = threading.Event()
        self._thread = None

    def poll(self):
        fresh = scan(self.root)
        with self._lock:
            old = self._files
            events = [("file_added", p) for p in fresh.keys() - old.keys()]
            events += [("file_removed", p) for p in old.keys() - fresh.keys()]
            events += [("file_changed", p) for p in fresh.keys() & old.keys() if fresh[p] != old[p]]
            self._files = fresh
        events.sort(key=lambda row: row[1].casefold())
        return self.store.events(events)

    def start(self):
        self._thread = threading.Thread(target=self._run, daemon=True)
        self._thread.start()

    def _run(self):
        while not self._stop.wait(POLL_SECONDS):
            try:
                self.poll()
            except (OSError, sqlite3.Error):
                logging.exception("PortWatch file scan failed")

    def stop(self):
        self._stop.set()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=POLL_SECONDS + 1)

    def file_count(self):
        with self._lock:
            return len(self._files)

    def files(self):
        with self._lock:
            return dict(self._files)


def git(root, *args, timeout=8):
    try:
        result = subprocess.run(["git", "-c", "core.quotepath=false", *args], cwd=root, stdin=subprocess.DEVNULL,
                                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, encoding="utf-8",
                                errors="replace", timeout=timeout, env={**os.environ, "GIT_OPTIONAL_LOCKS":"0"},
                                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0), check=False)
        return result.stdout.rstrip("\r\n") if result.returncode == 0 else ""
    except (OSError, subprocess.TimeoutExpired):
        return ""


def git_data(root):
    count_text = git(root, "rev-list", "--branches", "--count")
    count = int(count_text) if count_text.isdigit() else 0
    branch = git(root, "branch", "--show-current") or "Unavailable"
    raw = git(root, "log", "--branches", "-n", "30", "--date=iso-strict", "--pretty=format:%h%x09%an%x09%aI%x09%s")
    commits = []
    by_day = {}
    for line in raw.splitlines():
        parts = line.split("\t", 3)
        if len(parts) != 4:
            continue
        short, author, at, subject = parts
        commits.append({"hash":short, "author":author[:100], "at":at, "subject":subject[:200]})
    recent = git(root, "log", "--branches", "--since=181.days", "--date=iso-strict", "--pretty=format:%aI")
    for value in recent.splitlines():
        try:
            day = dt.datetime.fromisoformat(value).astimezone().date().isoformat()
            by_day[day] = by_day.get(day, 0) + 1
        except ValueError:
            continue
    status_raw = git(root, "status", "--porcelain=v1", "--untracked-files=normal", timeout=12)
    status_paths = [line[3:] for line in status_raw.splitlines() if len(line) > 3]
    staged_paths = {line[3:]:line[0] for line in status_raw.splitlines() if len(line) > 3 and line[0] != " "}
    staged_entries = sum(1 for line in status_raw.splitlines() if len(line) > 1 and line[0] != " ")
    unstaged_entries = sum(1 for line in status_raw.splitlines() if len(line) > 1 and line[1] != " ")
    status_changes = []
    for line in status_raw.splitlines():
        if len(line) <= 3:
            continue
        code = line[:2]
        state = "UNTRACKED" if code == "??" else "CONFLICT" if "U" in code or code == "AA" else "DELETED" if "D" in code else "ADDED" if "A" in code else "RENAMED" if "R" in code else "MODIFIED"
        status_changes.append({"state":state,"code":code,"path":line[3:][:240]})
    remote_names = git(root, "remote").splitlines()
    remotes = []
    for name in remote_names:
        url = git(root, "remote", "get-url", name)
        parsed = urlsplit(url)
        host = parsed.hostname or (url.split("@",1)[-1].split(":",1)[0] if "@" in url else "configured")
        remotes.append({"name":name[:40], "host":host[:100]})
    tags_raw = git(root, "for-each-ref", "--sort=-creatordate", "--format=%(refname:short)%09%(creatordate:iso-strict)%09%(subject)", "refs/tags")
    tags = []
    for line in tags_raw.splitlines()[:10]:
        p = line.split("\t",2)
        tags.append({"tag":p[0], "at":p[1] if len(p)>1 else "", "subject":p[2] if len(p)>2 else ""})
    return {"branch":branch,"commit_count":count,"commits":commits,"contributions":by_day,"commit_days":by_day,
            "status_entries":len(status_paths),"staged_entries":staged_entries,"unstaged_entries":unstaged_entries,
            "staged_paths":staged_paths,"status_paths":status_paths[:16],"status_changes":status_changes[:100],"remotes":remotes,"tags":tags}


def read_remote_refs(root, remote):
    env = {**os.environ, "GIT_OPTIONAL_LOCKS":"0", "GIT_TERMINAL_PROMPT":"0", "GCM_INTERACTIVE":"Never"}
    try:
        result = subprocess.run(["git", "ls-remote", "--heads", remote], cwd=root, stdin=subprocess.DEVNULL,
                                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, encoding="utf-8",
                                errors="replace", timeout=6, env=env,
                                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0), check=False)
    except (OSError, subprocess.TimeoutExpired):
        return False, {}
    if result.returncode != 0:
        return False, {}
    refs = {}
    for line in result.stdout.splitlines():
        parts = line.split("\t", 1)
        if len(parts) == 2 and re.fullmatch(r"[0-9a-fA-F]{40,64}", parts[0]) and parts[1].startswith("refs/heads/"):
            refs[parts[1][:200]] = parts[0].lower()
    return True, refs


def area_data(root, files):
    specs = [
        ("Backend","backend/app/","py","backend/app/main.py","FastAPI source detected","Source not detected"),
        ("Android","frontend/android/","code","frontend/android/gradlew.bat","Gradle wrapper detected","Build wrapper not detected"),
        ("Web","frontend/app/","code","frontend/package.json","Expo frontend detected","Frontend not detected"),
        ("AI/ML","backend/pricing_engine/","py",None,"Python source detected","No Python source detected"),
    ]
    result = []
    exts = {".py",".ts",".tsx",".js",".jsx",".kt",".java",".xml",".gradle"}
    for title,prefix,kind,exists,yes,no in specs:
        found = [p for p in files if p.startswith(prefix) and Path(p).suffix.lower() in ( {".py"} if kind=="py" else exts)]
        detected = (root / exists).is_file() if exists else bool(found)
        status = yes if detected else no
        if title=="Web":
            try:
                pkg=json.loads((root/"frontend/package.json").read_text(encoding="utf-8"))
                detected=bool(pkg.get("scripts",{}).get("web"))
                status="Expo web command configured" if detected else "Web command not detected"
            except (OSError,json.JSONDecodeError):
                status="Web command not detected"
        result.append({"name":title,"files":len(found),"status":status,"path":prefix.rstrip("/")})
    return result


def milestones(root):
    try: doc=(root/"docs"/"DEVELOPMENT_STATUS.md").read_text(encoding="utf-8").casefold()
    except OSError: return []
    rows=[]
    if "## implemented" in doc:
        rows.append({"name":"Core business workflows","status":"Implemented · documented","detail":"Source notes do not certify deployment."})
    if "authentication completion is now an active mandatory workstream" in doc:
        rows.append({"name":"Authentication completion","status":"In progress · documented","detail":"Provider and verification work remains in the latest checkpoint."})
    if "causal price elasticity estimation, dynamic promotion optimization" in doc:
        rows.append({"name":"Causal pricing & promotion optimization","status":"Planned · not implemented","detail":"The current project notes report no active estimator or optimizer."})
    return rows


def python_exe(root):
    venv=root/"backend"/"venv"/"Scripts"/"python.exe"
    return str(venv) if venv.is_file() else sys.executable


def check_catalog(root, latest):
    npm=shutil.which("npm.cmd") or shutil.which("npm")
    jest=root/"frontend"/"node_modules"/".bin"/("jest.cmd" if os.name=="nt" else "jest")
    expo=root/"frontend"/"node_modules"/".bin"/("expo.cmd" if os.name=="nt" else "expo")
    try: pkg=json.loads((root/"frontend"/"package.json").read_text(encoding="utf-8"))
    except (OSError,json.JSONDecodeError): pkg={}
    tests=list((root/"backend"/"tests").glob("test_*.py"))
    definitions=[
        ("frontend_tests","Frontend Jest tests","Test",bool(npm and pkg.get("scripts",{}).get("test") and jest.is_file()),"Jest test script"),
        ("backend_tests","Backend unit tests","Test",bool(tests),"Python unittest suite"),
        ("web_build","Expo Web build","Build",bool(expo.is_file() and pkg.get("scripts",{}).get("web")),"Expo static export"),
        ("android_build","Android debug build","Build",(root/"frontend"/"android"/"gradlew.bat").is_file(),"Gradle assembleDebug"),
    ]
    result=[]
    for key,label,kind,available,note in definitions:
        row=latest.get(key)
        result.append({"id":key,"label":label,"kind":kind,"available":available,"note":note if available else "Required local tooling not detected.",
                      "last":({"status":row["status"],"at":row["finished"],"seconds":row["seconds"],"output":row["output"],"code":row["code"]} if row else None)})
    return result


def execute_check(root, store, suite):
    py=python_exe(root)
    npm=shutil.which("npm.cmd") or shutil.which("npm")
    expo=root/"frontend"/"node_modules"/".bin"/("expo.cmd" if os.name=="nt" else "expo")
    if suite=="frontend_tests": command=[npm,"test","--","--runInBand"]; cwd=root/"frontend"; timeout=180
    elif suite=="backend_tests": command=[py,"-m","unittest","discover","-s","tests","-v"]; cwd=root/"backend"; timeout=180
    elif suite=="web_build": command=[str(expo),"export","--platform","web","--output-dir",".expo/dev-watch-web-export"]; cwd=root/"frontend"; timeout=300
    elif suite=="android_build": command=[str(root/"frontend"/"android"/"gradlew.bat"),":app:assembleDebug"]; cwd=root/"frontend"/"android"; timeout=600
    else: raise ValueError("Unknown check.")
    item=next((x for x in check_catalog(root,store.latest_checks()) if x["id"]==suite),None)
    if not item or not item["available"]: raise ValueError("Required local tooling was not detected.")
    started=stamp(); clock=time.monotonic()
    check_id=store.start_check(suite,started)
    try:
        done=subprocess.run(command,cwd=cwd,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,
                            text=True,encoding="utf-8",errors="replace",timeout=timeout,check=False,
                            creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0))
        status="passed" if done.returncode==0 else "failed"; output=done.stdout; code=done.returncode
        if status=="passed" and suite=="web_build":
            bundles=list((root/"frontend"/".expo"/"dev-watch-web-export"/"client"/"_expo"/"static"/"js"/"web").glob("*.js"))
            if not bundles:
                status="failed"; code=1; output += "\nExpo returned success, but the expected server-rendered web bundles were not found."
            else:
                output += "\nVerified browser bundles: %s"%len(bundles)
        elif status=="passed" and suite=="android_build":
            apk=root/"frontend"/"android"/"app"/"build"/"outputs"/"apk"/"debug"/"app-debug.apk"
            if not apk.is_file():
                status="failed"; code=1; output += "\nGradle returned success, but the expected debug APK was not found."
            else:
                output += "\nVerified debug APK: frontend/android/app/build/outputs/apk/debug/app-debug.apk"
    except subprocess.TimeoutExpired as exc:
        status="timed_out"; output=exc.stdout or ""; code=None
        if isinstance(output,bytes): output=output.decode("utf-8",errors="replace")
    except OSError as exc:
        status="failed"; output=str(exc); code=None
    store.finish_check(check_id,status,time.monotonic()-clock,code,output)
    return {"status":status,"suite":suite}


class DevWatch:
    def __init__(self,root):
        self.root=root.resolve(); self.store=Store(DB); self.store.interrupt_running_checks()
        self.watcher=Watcher(self.root,self.store)
        self.token=secrets.token_urlsafe(32); self.check_lock=threading.Lock()
        self._remote_scan_at=0.0; self._remote_state="NO REMOTE"
        self._monitor_stop=threading.Event(); self._monitor_thread=None
        self._gitinfo=git_data(self.root)
        self.store.observe_local_git(self._gitinfo)
    def start(self):
        self.watcher.start()
        self._monitor_thread=threading.Thread(target=self._monitor_loop,daemon=True)
        self._monitor_thread.start()
    def _monitor_loop(self):
        while not self._monitor_stop.is_set():
            try:
                self._refresh_git()
            except (OSError, sqlite3.Error):
                logging.exception("PortWatch Git monitor failed")
            self._monitor_stop.wait(POLL_SECONDS)
    def _refresh_git(self):
        gitinfo=git_data(self.root)
        self.store.observe_local_git(gitinfo)
        self._gitinfo=gitinfo
        now=time.monotonic()
        if now-self._remote_scan_at<REMOTE_POLL_SECONDS:
            return
        github_remotes=[r for r in gitinfo["remotes"] if r["host"].lower() in {"github.com","www.github.com"}]
        if not gitinfo["remotes"]:
            self._remote_state="NO REMOTE"
        elif not github_remotes:
            self._remote_state="NO GITHUB REMOTE"
        else:
            results=[]
            for remote in github_remotes:
                ok,refs=read_remote_refs(self.root,remote["name"])
                results.append(ok)
                if ok:
                    self.store.observe_remote_refs(remote["name"],remote["host"],refs)
            self._remote_state="ACTIVE" if results and all(results) else "UNAVAILABLE"
        self._remote_scan_at=now
    def stop(self):
        self._monitor_stop.set()
        self.watcher.stop()
        if self._monitor_thread and self._monitor_thread.is_alive():
            self._monitor_thread.join(timeout=POLL_SECONDS + 1)
    def snapshot(self):
        events=self.watcher.poll()
        gitinfo=dict(self._gitinfo)
        gitinfo.pop("staged_paths",None)
        commits=[{"kind":"commit","path":c["subject"],"at":c["at"],"hash":c["hash"],"author":c["author"]} for c in gitinfo["commits"]]
        files=[{"kind":e["kind"],"path":e["path"],"at":e["at"]} for e in events]
        git_events=self.store.git_events()
        recorded_commits={e["path"].split(" / ",1)[0] for e in git_events if e["kind"]=="commit_observed"}
        commits=[e for e in commits if e["hash"] not in recorded_commits]
        activity=sorted(commits+files+git_events,key=lambda x:x.get("at",""),reverse=True)
        latest=self.store.latest_checks()
        return {"watch":{"started":self.watcher.started,"files":self.watcher.file_count(),"poll":POLL_SECONDS},
                "git":gitinfo,"areas":area_data(self.root,self.watcher.files()),"events":activity[:40],
                "file_history":self.store.event_history(),"remote_history":self.store.remote_history(),"remote_state":self._remote_state,"milestones":milestones(self.root),
                "checks":check_catalog(self.root,latest),"captured":stamp()}


class Handler(http.server.BaseHTTPRequestHandler):
    server_version="ARTHIQ-DEVWATCH"
    def log_message(self,*args): pass
    def send(self,code,body,mime,headers=None):
        self.send_response(code); self.send_header("Content-Type",mime); self.send_header("Content-Length",str(len(body)))
        self.send_header("Cache-Control","no-store"); self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Referrer-Policy","no-referrer"); self.send_header("X-Frame-Options","DENY")
        self.send_header("Content-Security-Policy","default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
        for key,value in (headers or {}).items(): self.send_header(key,value)
        self.end_headers(); self.wfile.write(body)
    def json(self,code,data): self.send(code,json.dumps(data,ensure_ascii=False).encode(),"application/json; charset=utf-8")
    def allowed(self):
        local=self.client_address[0] in ("127.0.0.1","::1")
        host=(self.headers.get("Host") or "").lower() in ("127.0.0.1:%s"%PORT,"localhost:%s"%PORT)
        origin=self.headers.get("Origin")
        return local and host and (not origin or origin in ("http://127.0.0.1:%s"%PORT,"http://localhost:%s"%PORT))
    def session(self):
        c=http.cookies.SimpleCookie()
        try:
            c.load(self.headers.get("Cookie",""))
            return "devwatch" in c and secrets.compare_digest(c["devwatch"].value,SERVICE.token)
        except (http.cookies.CookieError,KeyError): return False
    def do_GET(self):
        if not self.allowed(): return self.json(403,{"error":"Local access only."})
        path=urlsplit(self.path).path
        if path=="/api/snapshot":
            if not self.session(): return self.json(403,{"error":"Reload the local dashboard to start a session."})
            return self.json(200,SERVICE.snapshot())
        assets={"/":("index.html","text/html; charset=utf-8"),"/index.html":("index.html","text/html; charset=utf-8"),
                "/style.css":("style.css","text/css; charset=utf-8"),"/app.js":("app.js","text/javascript; charset=utf-8")}
        if path not in assets: return self.json(404,{"error":"Not found."})
        try: body=(STATIC/assets[path][0]).read_bytes()
        except OSError: return self.json(500,{"error":"Dashboard asset unavailable."})
        cookie="devwatch=%s; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400"%SERVICE.token
        self.send(200,body,assets[path][1],{"Set-Cookie":cookie})
    def do_POST(self):
        if not self.allowed() or not self.session(): return self.json(403,{"error":"Local dashboard session required."})
        if urlsplit(self.path).path!="/api/check": return self.json(404,{"error":"Not found."})
        try:
            size=int(self.headers.get("Content-Length","0"))
            if size<1 or size>2048: raise ValueError()
            request=json.loads(self.rfile.read(size))
            suite=request.get("suite")
            if suite not in {"frontend_tests","backend_tests","web_build","android_build"}: raise ValueError()
        except (ValueError,json.JSONDecodeError,TypeError): return self.json(400,{"error":"Unknown check."})
        if not SERVICE.check_lock.acquire(blocking=False): return self.json(409,{"error":"Another local check is running."})
        try:
            result=execute_check(SERVICE.root,SERVICE.store,suite); self.json(200,result)
        except ValueError as exc: self.json(400,{"error":str(exc)})
        except Exception: self.json(500,{"error":"Local check could not be completed."})
        finally: SERVICE.check_lock.release()


class Server(http.server.ThreadingHTTPServer):
    daemon_threads=True
    allow_reuse_address=True


def main():
    global SERVICE,PORT
    parser=argparse.ArgumentParser()
    parser.add_argument("--port",type=int,default=18765)
    args=parser.parse_args()
    if args.port<1024 or args.port>65535: parser.error("Port must be 1024–65535.")
    PORT=args.port; SERVICE=DevWatch(ROOT); SERVICE.start()
    server=Server(("127.0.0.1",PORT),Handler)
    print("ARTHIQ DEVWATCH LIVE — local only: http://127.0.0.1:%s"%PORT,flush=True)
    try: server.serve_forever()
    except KeyboardInterrupt: pass
    finally: server.server_close(); SERVICE.stop()


if __name__=="__main__": main()
