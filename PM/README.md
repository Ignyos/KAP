# Project Management

## Source of Truth

- Status comes from the task's folder.
- This README holds roadmap priorities and sequencing.
- Task files hold requirements and details. PM documentation is the source of truth for planning and requirements.

## Working Branch Reference

Every task document must include a single `Working branch: <branch-name>` line
immediately after its title, separated by a blank line. Use the exact Git branch
name as plain text so the PM workflow script can correlate a branch with its task.

Use `Working branch: Pending assignment` when no working branch has been chosen.
Assign the branch before implementation begins. Keep the reference when the task
moves between statuses, including after its branch is merged or deleted.

## Production Deployment Date

Every task document must include a single `Production deployment date: <date>`
line immediately after its working-branch field. Use `YYYY-MM-DD` for the date
of successful production deployment, or `Pending deployment` until then.

Record the date only after production deployment succeeds. Retain it as a
reference for task cleanup; it does not replace the folder-based status.

## Statuses

Task documents are organized by status:

- `a_backlog/`: Ideas or tasks worth keeping track of that aren't yet ready or chosen for implementation.
- `b_planned/`: Tasks chosen for implementation with requirements sufficiently defined to begin work. A task moving from Backlog to Planned must have confirmed goals and boundaries, with no blocking open questions.
- `c_in-progress/`: Tasks currently being implemented or actively worked on.
- `d_in-review/`: Tasks merged into dev and awaiting approval to merge into production. Work awaiting validation before merging into dev remains In progress.
- `e_release-candidate/`: Tasks merged into dev and approved for inclusion in the next production release.
- `f_done/`: Tasks successfully deployed to production.

After a release is published and deployment is confirmed, its Done task
documents are to be deleted. Release notes summarize the release, and Git
history retains the task documents.

## Interactive Workflow

Run `.\pm-workflow.ps1` from PowerShell 7, or choose **PM Workflow** in VS Code's
Run/Debug menu. The script shows branch and working-tree context, correlates
tasks using their working-branch field, and allows explicit task selection.
PM Workflow is the sole Run/Debug configuration; the underlying scripts remain
available for direct execution.

The entry prompt shows only the branch and a clean/dirty summary, then suggests
an action in an orange-and-black header. Each choice explains its effect:
Yes proceeds to the suggested workflow, No exits, and Other opens task management
and other actions. The menu includes starting a task, changing its status,
reviewing and committing changes when available, and branch-appropriate
promotion, publish, and release actions. Enter alone does not approve an action.
On dev and main, no automatic task match is expected or warned about; select a
task explicitly when using task-management actions.

Start a task requires a clean working tree on `dev`. It lets the user select a
task, confirm moving it to In progress if needed, and optionally create and assign
a working branch. It also offers branch creation for an unassigned task already
In progress. An assigned branch is left unchanged.

On a dirty working branch or dirty dev, the suggested flow copies an AI preparation prompt
to the clipboard. AI is asked to update only the correlated or selected task
with factual work and validation notes and to write a temporary commit-message
file. After the pause, review all changes and the message before approving
staging and committing **all** working-tree changes. Declining leaves file edits
intact without staging or committing. The temporary message file is removed
when this flow ends.
On dev, explicitly select the task for AI notes; no branch match is inferred.
After an approved commit, the script reassesses the tree and offers publishing
on clean dev or promotion on a clean working branch, with separate approval.
Main retains its existing release preparation flow.

On a clean working branch, the suggestion explains that promotion opens a PR to
dev. The workflow checks PR history for the branch. It reuses an open PR, resumes
follow-up for a merged PR only when its head matches the current branch head,
and stops for a matching PR closed without merging. An earlier merged PR does
not stand in for later commits on the same branch. When opening a new PR, it
offers an optional What's New notice, compares its title and message with
notices on the branch and origin/dev, and requires separate confirmation before
adding a duplicate. After a local conflict check, it asks before pushing the
branch and creating or updating the PR. It shows the PR URL and checks GitHub's
merge state. It offers a separate merge confirmation only when GitHub reports
the PR mergeable and ready; otherwise, it leaves the PR open and explains the
reported state.

After a confirmed merge, the workflow saves local recovery information in the
Git directory, fast-forwards local dev, and offers moving the task to In review.
The move and its commit and push each require approval. If interrupted after
switching to dev, a clean subsequent run offers to verify the merged PR and
resume the status update. Uncommitted changes or local commits not yet pushed
must be reviewed and handled separately; recovery does not stage or push them
automatically. Once the status is confirmed on origin/dev, the local recovery
information is removed. A failure or declined status update does not undo the
PR merge. Diverged local dev stops the workflow rather than resetting it.

Status moves require confirmation, update relative inline Markdown links to the
task, and do not commit, push, or merge. When a task with no assigned branch is
moved to In progress from a clean `dev` working tree, the workflow offers to
create a working branch from `dev`, switch to it, and record its name in the
task. Branch creation requires separate confirmation; the move and branch
assignment remain uncommitted. If the working tree was already dirty, no branch
is created and the user is prompted to review the existing changes first.
Moving to Done requires the date of successful production deployment. The
script does not verify deployment itself.

On `dev`, the menu offers both existing Dev Publish modes; on `main`, it offers
Release. Clean is available on every branch and requires explicit confirmation
that it deletes all contents of `docs`, including application source files.
These actions require confirmation, preserve the invoked script's
prompts, and exit the PM workflow when finished. Errors stop the workflow.
Dev-to-main promotion remains manual; Release still runs on main.

Release candidates are a release-notes source, not a code gate: other changes
already merged into dev may also be deployed. Release lists In review tasks
and warns that they may be included. Its notes prompt uses candidate task
documents present on main as the primary source and the release diff for
verification. Candidate status changes must therefore reach main before Release.
After a pushed release and the sync step, Release offers to move all candidates
to Done only after explicit confirmation of successful production deployment
and entry of its date. It checks destination conflicts, lists previously Done
tracked task documents, and separately offers to delete them, defaulting to No.
Missing or invalid deployment dates and incoming relative Markdown links prevent
deletion until resolved; declining or blocking cleanup leaves the previous tasks
in place. It stages and displays deletions, task moves, and link updates for
review, then separately asks to commit them on main and push the commit.
Pushing main may trigger another production deployment. After the push, it
offers a separate main-to-dev sync using the existing PR workflow. Once the task
commit is confirmed on origin/dev, the workflow separately offers to delete the
previous tasks' local and origin working branches, defaulting to No. It skips
shared branches and branches still assigned to tasks on main or origin/dev,
checks each branch copy against the release commit, and separately asks before
deleting copies not verified as included (including possible squash merges).
If sync is not confirmed or branch metadata cannot be verified, it reports the
branches for manual review instead. The release tag remains on the original
release commit. If an action is declined or fails,
the workflow reports the remaining follow-up; declining the commit leaves
the changes staged. Test-only, WhatIf, and NoPush runs do not offer this move.
If deployment is not yet confirmed, move tasks later using task management.

The notice step accepts an optional title and message and assigns a UTC timestamp
ID. It reviews the JSON, warns about invalid or future-dated notices, and compares
a new ID with notices on the working branch and origin/dev. Warnings require a
separate decision before promotion continues. The comparison cannot verify IDs
of removed notices or individual browsers' dismissal history; review previous
production notices as well. Release separately displays and validates the notice
file after release notes are prepared and asks for approval before committing.
If validation reports warnings, a separate decision follows the commit before
tagging or publishing. Notices are optional; release notes remain separate.

## DB Change Deployment Gate Checklist

Use this checklist before deploying any branch that changes database schema, DB access behavior, or data write/read workflow.

### Release Gate
1. Import/export feature exists on the currently deployed data shape.
2. Export can complete successfully for real user data volume.
3. Import can restore a previously exported file into a clean app state.
4. Export/import round-trip preserves all critical records and relationships.
5. A manual backup is taken from the current production-like app state before deployment.
6. Backup file can be opened and sanity-checked (non-empty, expected sections/records).
7. Restore drill is performed at least once before deployment decision.
8. Deployment branch passes smoke tests on a clean database.
9. Deployment branch passes smoke tests on migrated data from a prior version.
10. No unhandled IndexedDB errors occur during startup, create, edit, delete, and navigation flows.
11. Recipe, list, template, category, and item data remain readable after migration.
12. Versioned recipe data (ingredients/instructions/tags) remains intact after migration.
13. Any new optional fields have backward-safe defaults for existing records.
14. Service worker and asset cache-busting versions are updated for release artifacts.
15. Rollback path is defined and tested (install previous build + restore backup).

### Smoke Test Scope (Minimum)
1. Create, edit, delete grocery list.
2. Create, edit, delete pantry entry; add item to target list.
3. Create recipe; add/edit/remove ingredient; add/edit/remove instruction.
4. Open recipe versions and switch versions.
5. Navigate home and section detail pages without runtime errors.

### Backup/Restore Procedure (Operator)
1. Open stable build (pre-DB-change branch) on isolated origin/profile.
2. Run export and save file with timestamp.
3. Copy backup file to a second location.
4. Install candidate build on test origin/profile.
5. Run import using backup file.
6. Execute smoke tests and validate record counts/spot checks.

### Go/No-Go Criteria
- Go only if all Release Gate items are checked.
- No-Go if any data-loss, unreadable-record, or startup/runtime DB error occurs.

### Notes
- Git branches do not isolate IndexedDB data.
- Use separate browser profiles or separate origins/ports when validating multiple branches.
