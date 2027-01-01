# PM Workflow UI Design

Working branch: Pending assignment
Production deployment date: Pending deployment

## Purpose
Design a VS Code extension for single-developer software-task tracking and delivery across repositories. Use KAP's current PM workflow as a reference, not as a product-specific dependency.

## Design Scope
- Sketch task selection and status changes, showing the selected task, what will change, and what requires approval.
- Review the existing [PM workflow](../../pm-workflow.ps1) when considering the design.

## Confirmed Direction
- Host the UI in VS Code.
- Do not make the extension KAP-specific; it should be usable with other repositories.
- Cover task selection and status changes, working-branch setup, change review and commit, PR promotion, dev publishing, and production release with post-release cleanup.
- Keep this work at the design stage. The implementation and reuse approach for the existing PowerShell workflow remain undecided.
- Before each side effect, show the selected task and the exact effects, then require a separate explicit approval. On failure, identify what completed, what did not, and the safe next step; do not silently retry or roll back.

## Initial Interaction Sketch
- Show the current branch and whether the working tree is clean or dirty, alongside a task selector showing each task's status, working branch, and deployment date.
- Present only actions available for the current repository state. For a status change, show the selected task, current and destination statuses, and the file/link changes before asking for approval.
- For multi-step actions, preview each consequential step and ask for approval separately. Keep progress, warnings, and failures visible, including any follow-up left incomplete.
- Do not show a task as deployed or Done until successful production deployment has been confirmed and its date recorded.

## Open Questions
- How should the extension work with repositories that do not use KAP's current PM files and scripts?
- How should the UI reuse or invoke existing PM workflow logic? This remains deferred until the design is reviewed.
