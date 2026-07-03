# Google Drive Sync Decision Log

## Purpose
Capture confirmed product decisions for Google account linking and cross-device sync before implementation.

## Decision Summary (Confirmed)
1. v1 sync is user-triggered, not automatic.
2. The product should show a visible reminder/indicator when local changes have not been synced.
3. Conflict handling should be configurable in settings.
4. Default conflict behavior should ask the user which version to keep.
5. Users should be able to sign out while keeping local IndexedDB data.
6. IndexedDB remains the local source for offline-first operation.

## Recommended Scope Decisions (Accepted)
1. v1 should sync all core user data domains instead of a limited subset.
2. v1 should exclude only device-local or transient state from cloud sync.
3. Offline edits should continue to be allowed locally and synced later when the user runs sync.

## Conflict and Offline Handling Direction
1. Non-conflicting changes should merge automatically during sync.
2. Conflicts should be detected when both local and cloud versions changed the same record since the last successful sync checkpoint.
3. Default conflict mode is Ask User with explicit choices.
4. Additional setting options should include Prefer Local and Prefer Cloud.
5. If sync is attempted while offline, the app should keep local edits and show clear feedback that sync could not run.

## Current Open Decisions
1. Exact UI wording and placement for unsynced-change indicators.
2. Whether the app should allow apply-to-all conflict choices during a sync run.
3. Whether v1 should support manual pull-only and push-only actions in addition to two-way sync.
4. How much sync history detail should be shown to the user after each run.

## Next Step
Use these decisions as the baseline for the v1 requirements document and implementation planning.
