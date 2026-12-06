import tempfile
import unittest
from pathlib import Path
import shutil
import subprocess

from server import Store, Watcher, git_data, read_remote_refs, scan, stamp


class WatcherTests(unittest.TestCase):
    def test_scan_skips_generated_and_secret_files(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "src").mkdir()
            (root / "node_modules").mkdir()
            (root / "src" / "main.py").write_text("x", encoding="utf-8")
            (root / ".env").write_text("SECRET=x", encoding="utf-8")
            (root / "node_modules" / "lib.js").write_text("x", encoding="utf-8")
            self.assertEqual(set(scan(root)), {"src/main.py"})

    def test_watcher_records_real_file_add_edit_delete(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary) / "project"
            root.mkdir()
            store = Store(Path(temporary) / "watch.sqlite3")
            watcher = Watcher(root, store)
            path = root / "app.py"
            path.write_text("one", encoding="utf-8")
            self.assertEqual(watcher.poll()[0]["kind"], "file_added")
            path.write_text("two different", encoding="utf-8")
            self.assertEqual(watcher.poll()[0]["kind"], "file_changed")
            path.unlink()
            self.assertEqual(watcher.poll()[0]["kind"], "file_removed")
            self.assertEqual(sum(store.event_history().values()), 3)

    @unittest.skipUnless(shutil.which("git"), "Git is required")
    def test_git_status_reports_actual_modified_and_untracked_paths(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary) / "checkout"
            root.mkdir()
            subprocess.run(["git", "init", str(root)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            subprocess.run(["git", "-C", str(root), "config", "user.name", "DevWatch Test"], check=True)
            subprocess.run(["git", "-C", str(root), "config", "user.email", "devwatch-test@example.com"], check=True)
            tracked = root / "tracked.txt"
            tracked.write_text("baseline", encoding="utf-8")
            subprocess.run(["git", "-C", str(root), "add", "tracked.txt"], check=True)
            subprocess.run(["git", "-C", str(root), "commit", "-m", "baseline"], check=True, stdout=subprocess.DEVNULL)
            tracked.write_text("modified", encoding="utf-8")
            (root / "untracked.txt").write_text("new", encoding="utf-8")
            changes = {item["path"]:item["state"] for item in git_data(root)["status_changes"]}
            self.assertEqual(changes, {"tracked.txt":"MODIFIED", "untracked.txt":"UNTRACKED"})

    @unittest.skipUnless(shutil.which("git"), "Git is required")
    def test_git_history_ignores_host_managed_agent_refs(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary) / "checkout"
            root.mkdir()
            subprocess.run(["git", "init", str(root)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            subprocess.run(["git", "-C", str(root), "config", "user.name", "DevWatch Test"], check=True)
            subprocess.run(["git", "-C", str(root), "config", "user.email", "devwatch-test@example.com"], check=True)
            tracked = root / "tracked.txt"
            tracked.write_text("project baseline", encoding="utf-8")
            subprocess.run(["git", "-C", str(root), "add", "tracked.txt"], check=True)
            subprocess.run(["git", "-C", str(root), "commit", "-m", "project baseline"], check=True, stdout=subprocess.DEVNULL)
            subprocess.run(["git", "-C", str(root), "branch", "-M", "main"], check=True)
            project_commit = subprocess.run(
                ["git", "-C", str(root), "rev-parse", "HEAD"], check=True, capture_output=True, text=True
            ).stdout.strip()

            tracked.write_text("agent checkpoint", encoding="utf-8")
            subprocess.run(["git", "-C", str(root), "commit", "-am", "host checkpoint"], check=True, stdout=subprocess.DEVNULL)
            host_commit = subprocess.run(
                ["git", "-C", str(root), "rev-parse", "HEAD"], check=True, capture_output=True, text=True
            ).stdout.strip()
            subprocess.run(["git", "-C", str(root), "update-ref", "refs/agents/test/checkpoint", host_commit], check=True)
            subprocess.run(["git", "-C", str(root), "update-ref", "refs/heads/main", project_commit], check=True)

            info = git_data(root)
            self.assertEqual(info["commit_count"], 1)
            self.assertEqual([commit["subject"] for commit in info["commits"]], ["project baseline"])

    @unittest.skipUnless(shutil.which("git"), "Git is required")
    def test_local_git_observations_record_branch_staging_and_commits(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary) / "checkout"
            root.mkdir()
            subprocess.run(["git", "init", str(root)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            subprocess.run(["git", "-C", str(root), "config", "user.name", "DevWatch Test"], check=True)
            subprocess.run(["git", "-C", str(root), "config", "user.email", "devwatch-test@example.com"], check=True)
            tracked = root / "tracked.txt"
            tracked.write_text("baseline", encoding="utf-8")
            subprocess.run(["git", "-C", str(root), "add", "tracked.txt"], check=True)
            subprocess.run(["git", "-C", str(root), "commit", "-m", "baseline"], check=True, stdout=subprocess.DEVNULL)

            store = Store(Path(temporary) / "watch.sqlite3")
            store.observe_local_git(git_data(root))
            subprocess.run(["git", "-C", str(root), "checkout", "-b", "qa-watch"], check=True, stdout=subprocess.DEVNULL)
            tracked.write_text("staged change", encoding="utf-8")
            subprocess.run(["git", "-C", str(root), "add", "tracked.txt"], check=True)
            info = git_data(root)
            self.assertEqual((info["staged_entries"], info["unstaged_entries"]), (1, 0))
            self.assertEqual(info["staged_paths"], {"tracked.txt":"M"})
            events = store.observe_local_git(info)
            self.assertEqual({event[0] for event in events}, {"branch_changed", "file_staged"})

            subprocess.run(["git", "-C", str(root), "commit", "-m", "record staged change"], check=True, stdout=subprocess.DEVNULL)
            events = store.observe_local_git(git_data(root))
            self.assertIn("commit_observed", {event[0] for event in events})
            self.assertIn("staged_state_cleared", {event[0] for event in events})
            self.assertEqual({event["kind"] for event in Store(Path(temporary) / "watch.sqlite3").git_events()},
                             {"branch_changed", "file_staged", "commit_observed", "staged_state_cleared"})

    def test_check_attempts_and_outcomes_are_persisted_separately(self):
        with tempfile.TemporaryDirectory() as temporary:
            store = Store(Path(temporary) / "watch.sqlite3")
            check_id = store.start_check("web_build", stamp())
            self.assertEqual(store.latest_checks()["web_build"]["status"], "running")
            store.finish_check(check_id, "passed", 1.25, 0, "Build output")
            self.assertEqual(store.latest_checks()["web_build"]["status"], "passed")

            store.start_check("android_build", stamp())
            store.interrupt_running_checks()
            self.assertEqual(store.latest_checks()["android_build"]["status"], "interrupted")

    def test_local_git_observation_tracks_staged_paths_beyond_dashboard_limit(self):
        with tempfile.TemporaryDirectory() as temporary:
            store = Store(Path(temporary) / "watch.sqlite3")
            baseline = {"branch":"main", "commits":[], "status_changes":[], "staged_paths":{}}
            store.observe_local_git(baseline)
            staged = {f"file-{index}.txt":"A" for index in range(150)}
            events = store.observe_local_git({**baseline, "staged_paths":staged})
            self.assertEqual(len(events), 150)
            self.assertIn(("file_staged", "file-149.txt", events[0][2]), events)

    @unittest.skipUnless(shutil.which("git"), "Git is required")
    def test_remote_watch_records_ref_changes_without_remote_url(self):
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary)
            bare = base / "remote.git"
            project = base / "checkout"
            subprocess.run(["git", "init", "--bare", str(bare)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            project.mkdir()
            subprocess.run(["git", "init", str(project)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            subprocess.run(["git", "-C", str(project), "config", "user.name", "DevWatch Test"], check=True)
            subprocess.run(["git", "-C", str(project), "config", "user.email", "devwatch-test@example.com"], check=True)
            source = project / "source.txt"
            source.write_text("first revision", encoding="utf-8")
            subprocess.run(["git", "-C", str(project), "add", "source.txt"], check=True)
            subprocess.run(["git", "-C", str(project), "commit", "-m", "first revision"], check=True, stdout=subprocess.DEVNULL)
            subprocess.run(["git", "-C", str(project), "remote", "add", "origin", str(bare)], check=True)
            store = Store(base / "watch.sqlite3")
            ok, refs = read_remote_refs(project, "origin")
            self.assertTrue(ok)
            self.assertEqual(refs, {})
            self.assertEqual(store.observe_remote_refs("origin", "local-test", refs, "2026-12-05T10:30:00+00:00"), [])

            subprocess.run(["git", "-C", str(project), "push", "origin", "HEAD:refs/heads/main"], check=True, stdout=subprocess.DEVNULL)
            ok, refs = read_remote_refs(project, "origin")
            self.assertTrue(ok)
            events = store.observe_remote_refs("origin", "local-test", refs, "2026-12-05T10:31:00+00:00")
            self.assertEqual(len(events), 1)
            self.assertEqual(events[0][0], "remote_ref_created")

            source.write_text("second revision", encoding="utf-8")
            subprocess.run(["git", "-C", str(project), "add", "source.txt"], check=True)
            subprocess.run(["git", "-C", str(project), "commit", "-m", "second revision"], check=True, stdout=subprocess.DEVNULL)
            subprocess.run(["git", "-C", str(project), "push", "origin", "HEAD:refs/heads/main"], check=True, stdout=subprocess.DEVNULL)
            ok, refs = read_remote_refs(project, "origin")
            self.assertTrue(ok)
            events = store.observe_remote_refs("origin", "local-test", refs, "2026-12-05T10:32:00+00:00")
            self.assertEqual(len(events), 1)
            self.assertEqual(events[0][0], "remote_ref_updated")
            self.assertNotIn(str(bare), events[0][1])
            self.assertEqual(store.remote_history(), {"2026-12-05": 2})


if __name__ == "__main__":
    unittest.main()
