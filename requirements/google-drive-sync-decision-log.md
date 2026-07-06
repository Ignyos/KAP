# Google Drive Sync Decision Log

## Purpose
Capture confirmed product decisions for Google account linking and cross-device sync before implementation.

## Decision Summary (Confirmed)
1. v1 sync is automatic by default when the app is active and connected.
2. The product should show a visible reminder/indicator when local changes have not been synced.
3. Conflict handling should be configurable in settings.
4. Default conflict behavior should ask the user which version to keep.
5. Users should be able to sign out while keeping local IndexedDB data.
6. IndexedDB remains the local source for offline-first operation.
7. Google Cloud projects should be environment-separated for KAP sync: keep the existing `Ignyos KAP Sync POC` project for developer/testing workflows, and use a separate production project named `Ignyos KAP Sync`.
8. Sync UX defaults are confirmed as: 20-second post-write debounce, startup sync when pending, focus sync with a 60-second cooldown when pending, reconnect sync when pending, and one active plus one queued run maximum.
9. Sync status text defaults are confirmed as: "Sync starting...", "Sync in progress...", "Sync complete", "Offline. Changes will sync when reconnected.", "Sign in to sync.", and "Sync failed. Try again.".

## Recommended Scope Decisions (Accepted)
1. v1 should sync all core user data domains instead of a limited subset.
2. v1 should exclude only device-local or transient state from cloud sync.
3. Offline edits should continue to be allowed locally and synced later through automatic retry behavior when the app is online.

## Conflict and Offline Handling Direction
1. Non-conflicting changes should merge automatically during sync.
2. Conflicts should be detected when both local and cloud versions changed the same record since the last successful sync checkpoint.
3. Default conflict mode is Ask User with explicit choices.
4. Additional setting options should include Prefer Local and Prefer Cloud.
5. If sync is attempted while offline, the app should keep local edits and show clear feedback that sync could not run.

## Current Open Decisions
1. Exact UI wording and placement for unsynced-change indicators.
2. Whether the app should allow apply-to-all conflict choices during a sync run.
3. Whether v1 should expose optional manual Sync Now fallback in settings.
4. Whether v1 should support manual pull-only and push-only actions in addition to automatic two-way sync.
5. How much sync history detail should be shown to the user after each run.

## Active UX Smoothing Work (In Progress)
1. Add immediate and final status feedback for every Sync Now click.
2. Make pending-sync state actionable with clear blocked reasons when sync cannot run.
3. Implement confirmed trigger policy (post-edit debounce, startup, focus, reconnect) with run coalescing.
4. Implement confirmed status text defaults and verify consistency across all sync entry points.

## Next Step
Use these decisions as the baseline for the v1 requirements document and implementation planning.
