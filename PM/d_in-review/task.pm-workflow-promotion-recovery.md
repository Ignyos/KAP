# PM Workflow Promotion Recovery

Working branch: feature/pm-workflow-recovery
Production deployment date: Pending deployment

## Purpose
Make promotion to dev recoverable after PM Workflow is interrupted or a pull request is handled outside the workflow.

## Requirements
- Reuse an existing open pull request for the working branch instead of creating another.
- Check GitHub's merge readiness and require explicit approval before merging.
- Recognize a merged pull request for the current branch head and resume the post-merge follow-up without merging again.
- Do not mistake an earlier merged pull request for later work on the same branch.
- Stop and explain the situation when a matching pull request was closed without merging.
- Preserve explicit approval for task-status moves, commits, and pushes; do not overwrite unrelated work.
- Explain the remaining follow-up when the workflow cannot safely resume.
- Test interruptions after pull request creation, merge, and task-status updates.

## Implementation and Validation
- Recovery identifies the current PR head, records unfinished post-merge follow-up locally, and leaves unrelated or unpushed changes for review.
- `node --test tests\pm-workflow.test.js`: 46 tests passed. GitHub behavior in the tests is mocked.
- The changes remain on the working branch and have not been merged into dev.
