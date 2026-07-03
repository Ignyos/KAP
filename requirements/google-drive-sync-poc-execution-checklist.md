# Google Drive Sync POC - Execution Checklist

## Purpose
Run a non-destructive Google Drive sync proof of concept for developer/test use only, validate behavior across two machines, and decide whether to proceed to full implementation.

## POC Scope
- [ ] Branch remains isolated to `feature/google-drive-sync`.
- [ ] Sync remains manual/user-triggered only.
- [ ] Existing local-first IndexedDB behavior remains primary and intact.
- [ ] POC uses Google OAuth Testing mode with explicit test users only.
- [ ] POC uses a dev-only Drive namespace path.

## Pre-Flight Guardrails
- [ ] No production release/deployment is planned from POC branch.
- [ ] No production OAuth credentials are used.
- [ ] No production Drive namespace path is used.
- [ ] No automatic/background sync is enabled.
- [ ] No destructive overwrite-only conflict mode is enforced by default.

## Google Registration (POC / Development Mode)

### 1) Google Cloud Project Setup
- [ ] Create or select a dedicated POC/development Google Cloud project.
- [ ] Project naming clearly indicates non-production usage.
- [ ] Record project metadata in team notes (project name/id, owner, created date).

### 2) API Enablement
- [ ] Enable Google Drive API.
- [ ] Enable required Google Identity/OAuth API surfaces for browser sign-in flow.

### 3) OAuth Consent Screen (Testing Mode)
- [ ] Configure OAuth consent screen.
- [ ] Set publishing status to `Testing`.
- [ ] Add app name and support/developer contact email.
- [ ] Add only required scopes for POC.
- [ ] Add test user accounts explicitly.
- [ ] Confirm users outside test-user list cannot use the app.

### 4) OAuth Credentials
- [ ] Create OAuth client ID for web app usage.
- [ ] Add authorized JavaScript origins for POC environments.
- [ ] Add authorized redirect URIs for POC environments.
- [ ] Confirm credentials are environment-scoped and not reused for production.

### 5) Dev Namespace Isolation
- [ ] Define root folder convention (example: `IgnyosApps`).
- [ ] Define app namespace (example: `kap`).
- [ ] Define environment namespace (example: `dev-poc`).
- [ ] Confirm final POC path (example: `IgnyosApps/kap/dev-poc`).
- [ ] Confirm app reads/writes only under assigned POC path.

## Application POC Wiring
- [ ] Add a feature flag that gates all sync functionality.
- [ ] Sync UI is hidden/disabled unless feature flag is enabled.
- [ ] Add settings controls for:
  - [ ] Link account / sign in
  - [ ] Sync now
  - [ ] Conflict mode
  - [ ] Sign out
- [ ] Add unsynced-change indicator for local edits.
- [ ] Add safe offline sync feedback message.
- [ ] Ensure sign-out disconnects cloud link but preserves local IndexedDB data.

## Two-Machine Test Setup

### Machine A
- [ ] Clone `feature/google-drive-sync` branch.
- [ ] Configure POC feature flag and credentials.
- [ ] Launch app and verify normal local behavior before linking.
- [ ] Link Google account.

### Machine B
- [ ] Clone `feature/google-drive-sync` branch.
- [ ] Configure POC feature flag and credentials.
- [ ] Launch app and verify normal local behavior before linking.
- [ ] Link same Google account used on Machine A.

### Cross-Machine Consistency Checks
- [ ] Both machines use same POC namespace path.
- [ ] Both machines use same payload schema version.
- [ ] Both machines report account linked status correctly.

## Scenario Test Matrix

### 1) Baseline Local Safety
- [ ] Local edits work with sync feature disabled.
- [ ] Local edits work with sync enabled before first sync.
- [ ] App remains usable if Google login is skipped.

### 2) Happy Path Sync (A -> B)
- [ ] Make edits on Machine A.
- [ ] Trigger `Sync now` on A.
- [ ] Trigger `Sync now` on B.
- [ ] Verify B receives expected data changes.

### 3) Reverse Direction (B -> A)
- [ ] Make edits on Machine B.
- [ ] Trigger `Sync now` on B.
- [ ] Trigger `Sync now` on A.
- [ ] Verify A receives expected data changes.

### 4) Offline Behavior
- [ ] Disconnect Machine A from network.
- [ ] Make local edits on A.
- [ ] Trigger sync and verify non-destructive offline message.
- [ ] Reconnect network.
- [ ] Trigger sync and verify pending changes reconcile.

### 5) Conflict Behavior
- [ ] Edit same record differently on A and B without syncing first.
- [ ] Run sync to trigger conflict detection.
- [ ] Verify default `Ask User` conflict flow.
- [ ] Verify selected conflict choice is applied correctly.
- [ ] Verify final merged result is deterministic.

### 6) Sign-Out Safety
- [ ] Sign out on one machine.
- [ ] Verify local IndexedDB data remains available.
- [ ] Verify cloud sync actions are blocked until relink.
- [ ] Relink and verify sync resumes correctly.

### 7) Error Handling and Recovery
- [ ] Simulate failed sync request and verify no local corruption.
- [ ] Retry sync after transient failure and verify recovery.
- [ ] Verify unsynced indicator lifecycle remains accurate.

## Logging and Evidence Capture
- [ ] Record each scenario run with date/time and machine.
- [ ] Record any setup friction in Google Console steps.
- [ ] Record conflict UX clarity issues.
- [ ] Record unexpected edge cases and repro steps.
- [ ] Capture final POC summary with pass/fail by scenario.

## POC Exit Criteria (Go / No-Go)
- [ ] No local data loss observed in tested scenarios.
- [ ] Two-machine sync works repeatedly for non-conflicting changes.
- [ ] Offline attempts fail safely and recover on reconnect.
- [ ] Conflict behavior is understandable and deterministic.
- [ ] Sign-out preserves local data and disables cloud sync until relink.
- [ ] Team can clearly decide: proceed, revise requirements, or pause.

## Post-POC Actions
- [ ] Update Google sync requirements based on proven findings.
- [ ] Update implementation checklist based on actual friction points.
- [ ] Add validated POC playbook to template folder (after confirmation).
- [ ] Remove or archive temporary POC-only wiring that is not intended for production path.
