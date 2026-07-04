# Google Drive Sync Template

## Purpose
Copy this folder into a future app repository when you want the same Google Drive sync pattern, app isolation rules, and onboarding structure.

## Contents
- `requirements/google-drive-sync-requirements.md`: v1 product requirements for automatic Google-linked sync while app is active.
- `requirements/google-drive-sync-implementation-checklist.md`: risk-ordered implementation plan.
- `requirements/google-drive-sync-cross-subdomain-blueprint.md`: shared pattern for multiple `*.ignyos.com` apps.
- `requirements/google-drive-sync-app-template.md`: per-app onboarding template.
- `requirements/google-drive-sync-decision-log.md`: confirmed product decisions and scope guardrails.
- `requirements/google-drive-sync-data-contract.md`: v1 cloud payload and local sync-manifest contract.

## Copy Guidance
- Keep the folder intact when copying into a future project.
- Rename app-specific placeholders after copy.
- Do not add cross-app data sharing to this pattern; use a private backend API if that is ever required.
