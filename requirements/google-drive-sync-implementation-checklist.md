# Google Drive Sync v1 - Implementation Checklist

## Scope
Implement Google account linking and automatic cross-device sync for core user data while preserving IndexedDB as the local source of truth.

## Confirmed Inputs
- [x] v1 sync is automatic by default when app is active and connected.
- [x] IndexedDB remains the local storage foundation.
- [x] Local data is preserved on sign-out.
- [x] Unsynced changes should be visible to the user.
- [x] Conflict behavior is configurable in settings.
- [x] Default conflict mode is Ask User.
- [x] v1 should sync core user data domains (excluding device-local/transient state).

## Phased Execution Order (Risk-First)

### Phase 1 - Auth and Link Foundation
Goal: Establish Google account linking safely without changing existing local flows.
- [ ] Define auth integration approach suitable for browser-hosted vanilla JS app.
- [ ] Add settings entry point for account link status.
- [ ] Implement Sign in with Google flow.
- [ ] Persist only safe account linkage metadata locally (no unsafe token handling).
- [ ] Implement Sign out flow that disconnects cloud link but preserves local IndexedDB data.
- [ ] Handle relink behavior when a different Google account signs in on the same device.

Exit criteria:
- [ ] User can link and unlink Google account.
- [ ] Signing out does not remove local data.
- [ ] Existing non-sync app flows remain unchanged.

### Phase 2 - Sync State Tracking
Goal: Track local unsynced state and expose clear sync status before cloud merge complexity.
- [ ] Implement local `syncStoreManifest` store using the record shape in `requirements/google-drive-sync-data-contract.md`.
- [ ] Add sync metadata model (last successful sync checkpoint, pending-local flag, last error/status).
- [ ] Mark unsynced state on local writes across core synced domains.
- [ ] Clear or downgrade unsynced state after successful sync.
- [ ] Add UI indicator for unsynced changes.
- [ ] Add status messaging for offline vs online sync readiness.

Exit criteria:
- [ ] Local edits reliably set unsynced indicator.
- [ ] Successful sync clears indicator.
- [ ] Offline state surfaces clear non-blocking feedback.

### Phase 3 - Cloud File/Data Contract
Goal: Define the cloud payload and deterministic checkpointing behavior.
- [ ] Adopt canonical cloud payload structure from `requirements/google-drive-sync-data-contract.md`.
- [ ] Define store/domain inclusion list and exclusion list for v1.
- [ ] Define timestamp/checkpoint fields required for conflict detection.
- [ ] Define idempotent read/write behavior for repeated automatic sync runs.
- [ ] Add schema versioning for sync payload evolution.
- [ ] Implement per-store metadata (`storesMeta`) and deterministic content hashing.

Exit criteria:
- [ ] Payload format is documented and versioned.
- [ ] Same local/cloud input produces deterministic merge results.

### Phase 4 - Automatic Sync Engine
Goal: Implement automatic two-way sync with automatic non-conflict merges.
- [ ] Define automatic sync triggers (for example: post-edit debounce, app startup, app focus, reconnect).
- [ ] Add sync scheduler/debouncer and run-coalescing to avoid overlapping sync executions.
- [ ] Implement per-store state transitions (`idle`, `pending`, `syncing`, `completed`, `error`, `conflict`) as defined in `requirements/google-drive-sync-data-contract.md`.
- [ ] Keep optional Sync Now action as manual fallback.
- [ ] On sync start: validate linked account and connectivity preconditions.
- [ ] Pull cloud payload and compute local-vs-cloud changes since last checkpoint.
- [ ] Auto-merge non-conflicting changes.
- [ ] Stage conflicting records for resolution flow.
- [ ] Commit merged result to local DB and cloud destination atomically per run policy.
- [ ] Update sync checkpoint only after successful run completion.
- [ ] Provide completion summary to user.

Exit criteria:
- [ ] Automatic sync merges non-conflicts automatically.
- [ ] Sync checkpoint updates only on successful completion.
- [ ] User receives clear status feedback without requiring explicit sync action.

### Phase 5 - Conflict Resolution UX and Settings
Goal: Implement configurable conflict handling with default Ask User behavior.
- [ ] Add conflict mode setting values:
  - Ask User (default)
  - Prefer Local
  - Prefer Cloud
- [ ] Implement Ask User conflict prompt with record context and side-by-side choice labels.
- [ ] Implement apply-decision logic per conflict for Ask User mode.
- [ ] Implement automatic conflict handling for Prefer Local mode.
- [ ] Implement automatic conflict handling for Prefer Cloud mode.
- [ ] Persist selected conflict mode in settings.

Exit criteria:
- [ ] Conflicts are resolved according to selected mode.
- [ ] Default mode prompts user decisions.
- [ ] Prefer Local/Cloud modes complete without prompts.

### Phase 6 - Offline and Recovery Behavior
Goal: Ensure predictable behavior when sync is triggered offline or after interrupted runs.
- [ ] If auto-sync attempts while offline, show explicit feedback and make no destructive changes.
- [ ] Ensure local pending changes remain intact after failed sync attempts.
- [ ] Ensure recoverable retries after transient errors.
- [ ] Ensure interrupted sync does not leave local data in inconsistent state.

Exit criteria:
- [ ] Offline sync attempt is safe and informative.
- [ ] Failed sync attempts do not lose local edits.
- [ ] Retry path is reliable.

### Phase 7 - Validation and Ship Readiness
Goal: Validate end-to-end behavior and confirm no regressions.
- [ ] Validate link/sign-out/sync workflows on a clean device profile.
- [ ] Validate two-device round trip for adds/edits/deletes.
- [ ] Validate unsynced indicator lifecycle across edit and sync paths.
- [ ] Validate each conflict mode path with same-record edits on two devices.
- [ ] Validate offline edit -> online manual sync reconciliation.
- [ ] Verify existing non-sync workflows remain stable.
- [ ] Resolve diagnostics in touched files.
- [ ] Update release notes for user-visible sync behavior (via CI/CD process).

Exit criteria:
- [ ] Definition of Done section is fully checked.

## Product Rules (Confirmed)
- [x] Sync is automatic by default in v1 when app is active and connected.
- [x] IndexedDB remains the local source of truth.
- [x] Users can sign out without deleting local data.
- [x] Unsynced local changes are visually indicated.
- [x] Core user data domains are in scope for sync.
- [x] Device-local/transient state is out of scope for cloud sync.
- [x] Default conflict behavior is Ask User.
- [x] Additional conflict modes include Prefer Local and Prefer Cloud.

## Product Rules (Open)
- [ ] Final UI placement/style for unsynced indicator.
- [ ] Whether Ask User mode includes an "apply to remaining conflicts" option in v1.
- [ ] Whether v1 should include pull-only or push-only advanced actions beyond automatic two-way sync.

## Implementation Surface Checklist
- [ ] Settings page/section for account status, conflict mode selection, sign-out, and optional Sync Now fallback.
- [ ] Shared settings keys for account link metadata, conflict mode, and sync checkpoint state.
- [ ] Sync service module for payload build, pull/push, merge, conflict detection, checkpoint updates, and automatic trigger coordination.
- [ ] DB/service integration to mark local writes as pending sync in synced domains.
- [ ] UI modal/prompt for Ask User conflict resolution.

## Sync UX Smoothing Plan (Confirmed Defaults)
Goal: Make sync behavior obvious, predictable, and actionable in settings.

### A) Sync Now User Feedback
- [ ] On Sync Now click, immediately show a visible "Sync requested" or "Sync starting" status.
- [ ] Disable Sync Now while a sync run is active and re-enable when complete/fail/offline-blocked.
- [ ] Ensure every Sync Now attempt resolves to one visible outcome: In progress, Completed, Offline, or Failed.
- [ ] Show `lastSyncAt` and `lastSyncResult` in the Google Drive Sync settings area.

### B) Pending-Changes Clarity
- [ ] If pending changes exist, show a reason/detail line (for example: pending stores count, offline blocked, account not linked).
- [ ] Ensure "Local changes are pending sync" is cleared only after a successful sync checkpoint update.
- [ ] Ensure pending state is not cleared on failed/offline/no-account sync attempts.

### C) Trigger Policy (Confirmed)
- [ ] Implement hybrid trigger policy:
  - Post-edit debounced sync (for example 15-30 seconds after writes).
  - App startup sync when pending changes exist.
  - App focus sync when pending changes exist.
  - Reconnect sync when pending changes exist.
  - Manual Sync Now fallback always available.
- [ ] Implement run coalescing behavior so overlapping triggers result in at most one active sync run.

### E) Default Policy (Confirmed)
- [ ] Use post-edit debounce default of 20 seconds after the most recent write.
- [ ] On app startup, run sync once after initial app load when pending changes exist.
- [ ] On app focus, run sync when pending changes exist and the last sync attempt is older than 60 seconds.
- [ ] On reconnect, run sync when pending changes exist after connectivity is restored.
- [ ] Keep Sync Now always available as manual fallback.
- [ ] Enforce at most one active sync run; if new triggers arrive while syncing, queue exactly one follow-up run.

### F) Default Status Text (Confirmed)
- [ ] Sync Now click: show "Sync starting..." immediately.
- [ ] Active run: show "Sync in progress...".
- [ ] Successful completion: show "Sync complete" and update last sync time.
- [ ] Offline blocked: show "Offline. Changes will sync when reconnected.".
- [ ] Account blocked: show "Sign in to sync.".
- [ ] Failed run: show "Sync failed. Try again.".

### D) UX Validation Checks
- [ ] Sync Now while online shows progress and completion feedback.
- [ ] Sync Now while offline shows clear non-destructive offline feedback.
- [ ] Offline edits keep pending state; reconnect triggers sync and clears pending on success.
- [ ] Repeated Sync Now clicks during active sync do not start parallel runs.

## Validation Checklist
- [ ] Sign in succeeds and account status is shown.
- [ ] Sign out succeeds and local records remain available.
- [ ] Local edits trigger unsynced indicator.
- [ ] Automatic sync attempt while offline shows safe feedback and no destructive writes.
- [ ] Automatic sync while online merges non-conflicting changes across devices.
- [ ] Ask User mode prompts conflicts and applies user choices.
- [ ] Prefer Local mode resolves all conflicts to local values.
- [ ] Prefer Cloud mode resolves all conflicts to cloud values.
- [ ] Post-sync checkpoint updates and unsynced indicator clears.
- [ ] No runtime errors in startup, settings, sync, and core data flows.

## Definition of Done
- [ ] All confirmed product rules are satisfied.
- [ ] Automatic sync flow works end-to-end across at least two devices.
- [ ] Conflict handling works in all configured modes.
- [ ] Offline behavior is safe and clearly communicated.
- [ ] No unresolved errors remain in touched files.
- [ ] Release notes updated for user-facing sync features (via CI/CD process).

## Explicitly Out of Scope (v1)
- Service-worker-only background sync while app is fully closed.
- Real-time sync push notifications.
- Multi-cloud provider support.
- Collaborative/shared-account editing.
- Advanced field-level merge beyond local-vs-cloud record choice.
