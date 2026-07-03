# Release v2026-07-03-21-25

## Overview
This release moves the app and deployment workflow to a docs-first model and adds safeguards for the developer preview host. It also adds planning documentation for upcoming Google Drive sync work.

## New Features
- **Developer Preview Banner**: Adds a persistent `Developer Preview: kap-dev.ignyos.com` banner when the app runs on the dev host.
- **Dev Deployment Workflow**: Adds a GitHub Actions workflow that deploys `docs/` content from the `dev` branch to the dedicated dev Pages repository.
- **Dev Publish Script**: Adds `dev-publish.ps1` and launch profiles to run build, commit, and optional push from the `dev` branch.

## Improvements
- **Docs-First Source Layout**: Uses `docs/` as the source of truth and removes the legacy `src/` tree.
- **Build Validation**: Updates `build.ps1` to validate deployment readiness of `docs/` instead of copying files into it.
- **Cache Refresh Reliability**: Updates asset version query strings and service worker cache name so new deployments load consistently.

## Bug Fixes
- **Dev Host Indexing Guard**: Applies `robots` metadata (`noindex, nofollow, noarchive`) on `kap-dev.ignyos.com` to prevent search indexing of preview content.

## Technical Changes
- Updated repository instructions and architecture docs to reflect `docs/` as the development source.
- Added Google Drive sync requirement, blueprint, decision log, and implementation checklist documents.
- Added a reusable Google Drive sync requirements template set under `template/google-drive-sync/`.

## Installation
1. Clone or pull the latest code from the repository.
2. Open `docs/index.html` in a web browser.

## Requirements
- Modern web browser with ES5 JavaScript support.
- LocalStorage and IndexedDB support for data persistence.

## Documentation
- Release history is available on GitHub Releases: https://github.com/Ignyos/KAP/releases
- Architecture and implementation guidance: `application-structure.md` and `VANILLA_JS_APPROACH.md`.
- Google Drive sync planning docs are under `requirements/` and `template/google-drive-sync/`.
