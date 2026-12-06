# ARTHIQ Engineering Ownership

This defines workstream boundaries for human and AI contributors. It does not imply that separate agents are currently running.

## Workstreams

| Workstream | Owns | Avoids |
|---|---|---|
| Core Application | `frontend/`, `backend/app/`, API contracts, authentication, business workflows, Android and Web app behavior | PortWatch runtime and Git remote/history operations |
| Development Watch | `development-watch/`, its dashboard, local watcher, checks and runtime-data exclusion | Business database access, application source changes, commits and pushes |
| GitHub Integration | Local Git configuration, GitHub Desktop association, remotes, branch tracking and remote synchronization verification | Application behavior and direct file ownership outside Git configuration |
| Independent QA | Read-only regression, API, Android/Web and Stitch comparison; reports defects with reproducible evidence | Shared-worktree edits and Git operations |

## Shared-worktree and Git rules

- One coordinating engineer owns all shared-checkout Git operations, including staging, branch changes, remote configuration, commits and pushes.
- Concurrent code changes require separate worktrees or independent working copies. Do not run multiple agents that edit the same checkout concurrently.
- QA works read-only by default. A fix returns to the owning workstream and is verified by QA after integration.
- No commit or push is made without explicit project-owner approval.
- Remote ref changes are observable synchronization evidence, but do not identify which person or Git client caused them.

## Current audit assignment

- Core Application: shared authentication-brand header implementation and app verification.
- Development Watch: inspect and maintain existing PortWatch; include its source while excluding runtime state.
- GitHub Integration: inspect local repository/tooling only. Remote creation or association awaits the owner-selected private repository.
- Independent QA: performed sequentially by the coordinator in the shared checkout; no separate QA agent or parallel worktree is active.

## Worktree setup constraint

The current repository has no commit history yet. Do not create worker worktrees from an empty or unreviewed baseline. Once the owner approves a baseline commit, create one worktree per concurrent coding task and keep Git publication under the coordinating engineer.
