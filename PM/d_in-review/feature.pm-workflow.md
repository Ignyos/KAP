# PM Workflow

Working branch: feature/pm-workflow-dirty-dev
Production deployment date: Pending deployment

## Purpose
Provide one interactive PowerShell entry point for project-management actions
that dovetails with the existing development and production release scripts.

## Confirmed Requirements
- One script presents a menu of PM actions.
- Detect the current Git branch and use the task's working-branch reference to
  correlate it with a task document.
- Offer logical actions based on the current branch and task status.
- Allow moving a task document from one status folder to another.
- Use the status definitions in the PM README; the task's folder remains the
  source of truth for its status.
- Every task document includes the working-branch field defined in the PM README.
- Every task document includes the production-deployment-date field defined in
  the PM README. Record successful production deployment as `YYYY-MM-DD`; leave
  it pending until deployment succeeds and retain it for cleanup reference.
- Add a PM Workflow Run/Debug configuration in VS Code that launches the script.
- Call the existing clean, dev-publish, and release scripts directly when appropriate,
  rather than attempting to start another VS Code Run/Debug configuration.
- Use PM Workflow as the sole Run/Debug configuration; keep the underlying
  scripts available for direct execution.
- Preserve the invoked scripts' prompts and approval gates.
- The full menu includes context, task selection, status moves, and Exit.
  Dev Publish modes are available only on dev; Release is available only on main.
- Clean is available on every branch, with explicit approval acknowledging
  deletion of all application source files and other contents in docs.
- Warn when a working branch has no unique matching task and allow explicit
  selection. Do not automatically match tasks or display that warning on dev or main.
- Allow any status move after confirmation; moving to Done requires a confirmed
  successful production deployment date.
- Status moves preserve relative inline Markdown links and do not commit, push,
  merge, or switch branches without separate confirmation.
- When a task without an assigned branch is moved to In progress from a clean
  dev working tree, offer to create and switch to a new working branch and
  update the task's branch reference, with separate confirmation. Do not
  create a branch when the working tree was already dirty.
- Exit after an invoked clean/publish/release workflow returns; failures stop with an error.

## Suggested Action Entry Flow
- Initially show the current branch and a compact clean/dirty working-tree
  summary instead of listing individual file statuses.
- Show an orange-and-black suggested-action header based on the branch and
  working-tree state, with explicit Yes, No, and Other choices explaining their effects.
- Label Other as task management and other actions, including changing task
  status; list the available statuses in the Change task status menu label.
- Other opens the full menu.
- The menu offers guided actions to start a task, change status, review and
  commit changes, and promote, publish, or release when applicable.
- Start a task requires clean dev, selects a task, and offers a confirmed move
  to In progress and working-branch creation. It can offer branch creation for
  an unassigned task already In progress; it does not replace assigned branches.
- No exits without taking action.
- On a clean working branch, suggest promotion to dev for testing.
- On a dirty working branch or dirty dev, suggest AI-assisted review and committing
  before promotion or publishing.
- On dirty dev, explicitly select the task for AI notes rather than inferring
  a branch match.
- On clean dev, suggest publishing for testing; on main, retain release preparation.
- Enter alone does not approve a push or merge.

## Dirty Working Branch and Dev Commit Flow
- Show the changes being considered for the commit.
- Generate an AI prompt and copy it to the clipboard for the user to give to AI.
- The prompt requests a factual commit message based on the changes.
- The prompt identifies the task document correlated with the working branch
  and explicitly lists any other confirmed related task documents to update.
  Do not infer additional task associations.
- Instruct AI to update those task documents with factual notes about work
  completed, validation performed, and remaining work, based on available evidence.
- Keep implementation notes and task status consistent with confirmed progress.
  Status is determined by the task's folder; a commit alone does not mean the task
  has reached dev or production.
- Do not move task documents or record a production deployment date without
  confirmation that the corresponding promotion or deployment succeeded.
- Pause for AI assistance and user review of the commit message and the files
  that will be committed, including AI-edited task documents.
- Commit only after explicit approval; declining stops without committing.
- After committing, reassess the branch and offer promotion on a clean working
  branch or publishing on clean dev.
- Committing and promoting or publishing require separate approvals.
- For now, authorize updates only to the correlated or explicitly selected task.
- AI writes the message to a temporary plain-text file. The script displays it
  and the changed-file summary for review, and removes the temporary file on exit.
- Display the message immediately before final commit approval under a black-text,
  orange-background SUGGESTED COMMIT MESSAGE banner, with orange message text.
  Hosts without ANSI color support use the closest built-in color, DarkYellow.
- Stage all working-tree changes only after explicit approval, including AI
  task edits. Check for changed repository content during approval before committing.

## Working-to-Dev Promotion
- Require a clean working branch and a correlated or explicitly selected task.
- Fetch origin/dev and check for conflicts before requesting approval.
- After approval, push the working branch, create a PR targeting dev, and merge
  using a merge commit without bypassing repository checks.
- Stop if the checked branch tips change, conflict checks fail, or PR creation
  or merging fails. Confirm that GitHub reports the PR as merged.
- After a successful merge, switch to local dev and fast-forward to origin/dev.
  Stop rather than reset a diverged local dev.
- Only then offer the task move to In review, with separate approval to commit
  and push that status update. Leave the production-deployment date unchanged.
- Declining or failing the post-merge update does not undo the promotion.

## Current Implementation
- The task working-branch field is documented and present in existing task files.
- The production-deployment-date field is documented and present in existing
  task files; all currently remain pending deployment.
- The interactive script and PM Workflow VS Code entry point are implemented.
- The suggested-action entry flow, clipboard-based AI commit flow, and
  working-to-dev PR promotion are implemented.
- The suggested commit message is highlighted immediately above approval with
  an orange-and-black banner and orange text, with a DarkYellow fallback.
- Automated tests cover approvals, AI task edits, commits, PR promotion and
  post-merge status updates, and conflict handling using isolated repositories.
- Dev-to-main promotion remains manual.
- The follow-up branch extends the existing AI-assisted commit flow to dirty dev;
  the task stays In review during continued real-world validation.
- Moving an unassigned task to In progress from clean dev offers separately
  confirmed working-branch creation and assignment.
- Other includes guided start-task, review/commit, and promotion choices in
  addition to the existing status, publish, release, and clean actions.

## Validation Performed
- On 2026-12-05, the dirty-dev follow-up passed all 28 tests with
  `node --test tests\pm-workflow.test.js tests\release-sync.test.js`. New cases
  cover explicit task selection on dirty dev, reassessment before publishing,
  cancellation without committing, and unchanged dirty-main release behavior.
- On 2026-12-05, `node --test tests\pm-workflow.test.js tests\release-sync.test.js`
  passed all 24 tests.
- PM tests exercise menu selection, task moves and link preservation, deployment
  date entry, explicit approvals, AI-assisted commits, content changes during
  approval, conflict checks, and post-merge status updates.
- After the commit-message display change on 2026-12-05,
  `node --test tests\pm-workflow.test.js` passed all 18 PM tests, including
  verification that the banner and message follow the change summary and precede
  the approval prompt.
- Git operations in these tests use isolated repositories; clipboard preparation
  and GitHub CLI interactions are mocked. They do not verify a live GitHub PR.
- A non-mutating smoke test on this working branch confirmed the compact
  branch/status display, correlated task, suggested commit action, and No exit.
- `git diff --check` passed during commit preparation.

## Remaining Work
- The user reported that the PM Workflow completed successfully and moved this
  task to In review for continued real-world use. Production deployment is pending.
- Validate the clarified menu labels and shared-branch behavior during continued use.
- Dev-to-main automation remains undefined and is not implemented.

## Open Questions
- What are the exact dev-to-main promotion steps and gates?
