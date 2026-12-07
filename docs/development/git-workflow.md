# Git delivery workflow

Deliver the authorized commit, push or pull request. Confirm branch ownership and preserve concurrent and uncommitted work. Publication requires explicit authorization.

## Branches and ownership

- `main` changes through pull requests only. Merge into `main` requires explicit user approval for that merge; implementation or delivery authorization is not merge approval.
- Use a temporary integration branch to combine accepted task work. It is a staging point, not a replacement for `main` or permission to merge into it.
- Use the existing project checkout. Use an owned worktree only when two writers would edit overlapping files at the same time.
- Name task branches `feat/<topic>`, `fix/<topic>` or `docs/<topic>` according to scope. Keep commits atomic and write commit messages and repository content in English.
- Preserve existing evidence and shared Git history. Never force-push a shared branch.

## Deliver the requested scope

For PR delivery, verify the remote head and PR status. Link each created, taken-over or pushed PR in T3, including every stack layer. Report linking failures.

Run the checks relevant to the change and report results and blockers. Verify the branch and status before handoff. Check the remote head if you pushed and the PR status if PR delivery was requested.

This workflow does not grant broad automatic merge permission. Merging task work into an integration branch must stay within the coordinator's authorized integration scope. Do not merge into `main` without explicit user approval.

## Cleanup

Remove a task branch/worktree only after its required payload and evidence are integrated and verified, its checkout is clean, and its owner confirms there is no active task binding or resource that requires it. Preserve concurrent or unintegrated work. Follow the established consolidation/archive procedure where needed; cleanup is not a substitute for delivery.

## Enforced checks and local tooling

GitHub's active `Protect main delivery` ruleset requires PRs, resolved review conversations and the GitHub Actions checks `Library checks` and `Svelte build` against an up-to-date base. Force pushes and deletion of main are blocked. The approval count is zero for this individually maintained repository; agent review reports are not GitHub human approvals. The explicit user-authorization rule for merging still applies. Repository merges preserve commits; automatic branch deletion stays disabled to protect active T3 bindings.

New T3 threads use the shared project checkout. The versioned `t3.json` provides manual Setup, Check and UI build actions. Run Setup to install from the frozen lockfile when a checkout needs dependencies. Project overrides take precedence. Keep private tooling in the ignored `.codex/` directory and credentials out of Git.

Local repository Git settings use `pull.ff=only` and `push.default=simple`. These settings are not cloned with Git; configure them for each new clone if needed. Do not weaken conflicts or force-push to make delivery succeed.
