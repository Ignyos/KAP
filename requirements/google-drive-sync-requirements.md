# Google Drive Sync v1 Requirements

## Purpose
Define v1 requirements for linking a Google account and syncing core app data across devices while preserving IndexedDB as local storage.

## Confirmed Current State
- The app is local-first and stores data in IndexedDB.
- Data import/export flows already exist and can move full data snapshots.
- There is no Google account linking or cloud sync workflow today.

## Confirmed Goals
- Allow users to sign in with Google to link app data to a cloud account.
- Keep IndexedDB as the local data store.
- Make v1 sync automatic by default when the app is active and connected.
- Show users when local changes are unsynced.
- Sync core user data across devices for the same linked account.
- Preserve local data when a user signs out.
- Provide conflict handling that defaults to user choice.

## Functional Requirements (Confirmed)
1. The app provides a Google sign-in flow to link a user account.
2. The app provides a sign-out action that does not delete local IndexedDB data.
3. The app automatically attempts sync when the app is active and online, including after local edits and reconnect events.
4. The app may provide an optional user-triggered Sync action as a fallback.
5. The app indicates when local changes are pending sync.
6. Sync includes core user data domains required to reconstruct user content on another device.
7. Sync excludes device-local or transient app state.
8. When offline, the app continues allowing local edits.
9. If sync is attempted while offline, the app shows clear feedback and keeps local edits unchanged.
10. During sync, non-conflicting changes merge automatically.
11. During sync, conflicts are detected when both sides changed the same record since the last successful sync checkpoint.
12. Default conflict behavior is Ask User per conflict.
13. Conflict settings include:
   - Ask User (default)
   - Prefer Local
   - Prefer Cloud
14. A sync run produces user-visible completion feedback.

## Data Scope Requirements
1. v1 syncs all core user data domains.
2. v1 excludes these categories from cloud sync:
   - Device-only UI preferences.
   - Temporary runtime state.
   - Session/auth tokens.
3. Synced data must round-trip without loss of fields that are currently persisted locally.
4. v1 remote payload and local sync manifest must follow the contract in `requirements/google-drive-sync-data-contract.md`.

## Conflict Resolution Requirements
1. Conflict prompts must identify the record in conflict in user-readable terms.
2. Ask User mode must allow selecting local or cloud value for each conflict.
3. Prefer Local mode applies local value for all detected conflicts in the sync run.
4. Prefer Cloud mode applies cloud value for all detected conflicts in the sync run.
5. Conflict decisions must be applied consistently within a single sync execution.

## Offline and Unsynced-State Requirements
1. Local writes must continue regardless of connectivity.
2. The app must track whether local changes exist since last successful sync.
3. The app must render an unsynced indicator when pending local changes exist.
4. The app must clear or downgrade unsynced state after successful synchronization.

## Account and Security Requirements
1. Google account linking must require explicit user sign-in consent.
2. Sync operations must be scoped to the currently linked Google account.
3. Signing out must disconnect cloud sync from the device session without destroying local content.
4. The app must prevent accidental sync to a different account without explicit relink/sign-in.

## UX Requirements
1. Settings should include a sync area showing account status and sync controls.
2. Sync controls should include at least:
   - Link account / Sign in
   - Sync now (optional fallback)
   - Sign out
   - Conflict mode selection
3. The app should present concise status messaging for:
   - Sync in progress
   - Sync completed
   - Offline / sync unavailable
   - Conflicts requiring decisions
4. v1 should optimize for low-friction automatic sync while preserving clarity.

## Non-Functional Requirements
1. Local app usage must remain fully usable without cloud connectivity.
2. Sync operations should fail safely without data loss.
3. Sync behavior should be deterministic for the same local/cloud input state and conflict mode.
4. v1 automatic sync behavior should work consistently in standard browser contexts without requiring service-worker-only APIs.

## Out of Scope (v1)
- Service-worker-only background sync while the app is fully closed.
- Real-time push-triggered sync from external notifications.
- Multi-provider cloud support beyond Google.
- Cross-account data sharing.
- Advanced conflict merge tooling beyond local vs cloud selection.

## Acceptance Checks
- [ ] User can link a Google account.
- [ ] Sync runs automatically when app is active and online.
- [ ] Optional Sync Now fallback (if present) works safely.
- [ ] User sees an unsynced-change indicator after local edits.
- [ ] User can continue editing while offline.
- [ ] Sync while offline shows clear feedback and preserves local edits.
- [ ] Non-conflicting records merge automatically.
- [ ] Conflicting records prompt user choices in default mode.
- [ ] Conflict mode setting supports Ask User, Prefer Local, and Prefer Cloud.
- [ ] User can sign out without deleting local IndexedDB data.
- [ ] Core user data syncs across devices through automatic sync behavior.

## Open Questions
- Which exact stores/record sets are included in "core user data" for first implementation order?
- Should conflict prompts support an "apply this choice to all remaining conflicts" action in v1?
- What exact UI pattern should be used for unsynced indicators (header badge, settings warning, timed notice, or combination)?
- Should sync summary include per-domain counts (inserted, updated, unchanged, conflicted)?
- Should v1 expose separate actions for pull-only and push-only, or only automatic two-way sync plus optional manual fallback?

## Sync UX Smoothing Plan (Confirmed)
This plan captures observed UX friction and defines the confirmed v1 UX behavior.

### Observed Friction
- Sync Now click appears to do nothing.
- "Local changes are pending sync" appears without clear actionable feedback.
- Automatic trigger cadence is not yet explicitly confirmed.

### Proposed UX Behavior
1. Sync Now should always produce immediate visible state and a final visible result.
2. Pending-sync messaging should include concise reason/status details when sync cannot proceed.
3. Automatic sync should use explicit trigger policy instead of implicit behavior.

### Confirmed Trigger Policy
- Post-edit debounced trigger.
- App startup trigger when pending changes exist.
- App focus/reconnect triggers when pending changes exist.
- Manual Sync Now fallback always available.
- Run coalescing so only one sync run is active at a time.

### Confirmed Default Trigger Cadence
- Post-edit debounce: 20 seconds after last local write.
- Startup trigger: one sync after app startup when pending changes exist.
- Focus trigger: one sync on focus when pending changes exist and last sync attempt is older than 60 seconds.
- Reconnect trigger: one sync when network connectivity is restored and pending changes exist.
- Coalescing: one active sync plus one queued follow-up run maximum.

### Confirmed Default Sync Status Text
- Sync starting: "Sync starting..."
- Sync in progress: "Sync in progress..."
- Sync complete: "Sync complete"
- Offline blocked: "Offline. Changes will sync when reconnected."
- Account blocked: "Sign in to sync."
- Sync failure: "Sync failed. Try again."

### Proposed Acceptance Additions
- Sync Now click always surfaces progress or a clear blocked reason.
- Pending-sync status clears only after successful sync completion.
- Repeated Sync Now clicks while syncing do not create overlapping sync runs.
