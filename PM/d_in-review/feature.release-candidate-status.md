# Release Candidate Status

Working branch: dev
Production deployment date: Pending deployment

## Purpose
Add a Release candidate status between In review and Done so the set of tasks included in a production release is explicit, and use that set as the primary source for release notes.

## Background
Today, In review means merged into dev and awaiting approval to merge into production, and Done means merged into production. Nothing marks which tasks are part of a given release; the release set is implicit. Because production is a dev-to-main promotion, everything merged into dev ships when main is updated, so Release candidate is an intent and documentation marker, not a code gate.

## Requirements
- Add the `e_release-candidate/` status folder and rename `e_done/` to `f_done/`, keeping alphabetical status ordering. `e_done/` is currently empty.
- Define Release candidate in `PM/README.md` as: merged into dev and approved for inclusion in the next production release.
- Update `pm-workflow.ps1` to recognize six statuses: widen the folder regex from `[a-e]` to `[a-f]`, change the status-count check from five to six, and include the new status in the change-status menu label.
- Tasks enter Release candidate through the existing change-status workflow or by manually moving the file; no new automation is required for entry.
- The Release flow's AI release-notes prompt uses Release candidate task documents as the primary source, with the diff retained as backup and verification.
- The Release flow warns when In-review tasks exist that are not Release candidates, because their code ships with the release regardless.
- After a successful release, the workflow offers to bulk-move all Release candidate tasks to Done with one shared production deployment date.
- Before moving candidates, list previous Done tasks and separately offer to delete them. Check for incoming relative Markdown links and destination conflicts first.
- After approved previous-Done cleanup is committed, pushed, and synced to dev, separately offer to delete the associated local and origin working branches. Protect shared branches and branches still assigned to tasks; separately confirm deletion of branch copies whose inclusion in the release cannot be verified.
- Moving to Done keeps its existing deployment-date requirement.
- Update `tests/pm-workflow.test.js` fixtures and add coverage for the new status behavior.

## Open Questions
- None currently.

## Implementation and Validation
- The release-candidate workflow was included in the 2026-12-07 release; the previous-Done cleanup changes are not yet deployed.
- A pushed release offers the bulk move after the sync step only when the operator confirms successful production deployment and provides its date. Post-release changes require separate review, commit, and push approvals.
- Previous-Done cleanup preserves linked tasks or tasks without valid deployment dates and stops on destination conflicts; untracked or ignored files are not deleted.
- Branch cleanup checks task assignments on main and origin/dev, asks separately about unverified branch copies, and checks for branch changes before deletion. The release workflow suite passed 31 tests after implementation; cleanup also has a regression test for non-ASCII task paths.
- The release workflow suite passed 25 tests, and three focused PM task-move tests passed after the cleanup changes.
- The release workflow suite passed 15 tests, and four focused PM status-move tests passed. A full PM workflow run also exposed the existing shared-branch choice-label test mismatch.
