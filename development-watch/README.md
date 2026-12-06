# ARTHIQ DEVWATCH

Standalone local developer broadcast dashboard for ARTHIQ. It stays separate from the Expo shopkeeper app, backend routes, MongoDB business records, and researcher UI. Python's standard library is the only server dependency.

## Run

From PowerShell:

    cd C:\ARTHIQ\development-watch
    ..\backend\venv\Scripts\python.exe server.py

If the project virtual environment is unavailable, run python server.py. Open http://127.0.0.1:18765. Stop with Ctrl+C. The server binds to loopback only; it has no LAN/public host option. To use another loopback port, pass --port followed by a free port.

## Live information

- A background Git monitor records observed branch changes, staged-path changes, and newly observed commits. Commit counts and history use local branch refs only; host-managed agent/checkpoint refs are not reported as project commits. The dashboard also shows current staged and unstaged counts, Git status entries, configured remote names/hosts, and tags from read-only Git commands.
- File changes are detected by a 2.5-second poll of file size and modification time, then stored in a local SQLite database under .runtime/. The watcher takes a baseline when it starts and does not backfill earlier changes. It cannot reliably attribute an edit to Codex, VS Code, or another process, and changes made while the server is stopped are not captured.
- GitHub branch refs are checked read-only every 20 seconds by the background monitor using configured Git credentials (including Git Credential Manager). Requests disable interactive prompts. The monitor records branch names and short commit IDs, never remote URLs or credentials. A changed remote ref verifies a remote synchronization after the baseline; it cannot attribute the operation to a person or client, nor prove which local push attempt caused it.
- The first successful remote check establishes a baseline and is not shown as a new event. Checks distinguish running, passed, failed, timed-out, and interrupted attempts. If the service restarts while a check is marked running, it records the attempt as interrupted rather than implying success. GitHub Actions results remain on GitHub and are not queried by this local dashboard.
- Backend, Android, Web, and AI/ML cards describe detected folders, code-file counts, or configured tooling; they do not represent feature completion. Milestones come from docs/DEVELOPMENT_STATUS.md.
- Build/test statuses show NOT RUN until a local developer starts a fixed test/build action in the UI. Available actions use the existing Jest, unittest, Expo Web export, and Android Gradle tooling. They do not install, deploy, publish, or push.
- The 14-day activity chart uses observed local file events, actual local commit dates, and observed remote branch ref changes. An empty history is shown as empty.

## Local protection

The service binds to 127.0.0.1, checks the request origin, issues an HttpOnly SameSite session cookie, applies a restrictive Content Security Policy, and serves only the dashboard assets and explicit API routes. Its SQLite history survives dashboard refreshes and service restarts. The service must be started again after it exits; file edits made while it is stopped are not backfilled. It does not read .env values, customer or shopkeeper data, MongoDB, or file contents. Common secret-like files are excluded from the watcher. Do not reverse-proxy or expose this port publicly.

The root `.gitignore` excludes `development-watch/.runtime/`; Python caches remain excluded. PortWatch source and tests are regular repository files.

## Tests

From C:\ARTHIQ:

    python -m unittest discover -s development-watch -p "test_*.py" -v
