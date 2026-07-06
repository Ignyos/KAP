# Google Drive Sync Architecture (Concise)

## Purpose
Define the sync architecture in one concise reference so implementation and troubleshooting stay consistent.

## Core Strategy
- Local-first: IndexedDB is always writable and remains source of truth for active device operations.
- Cloud sync: Google Drive stores per-store JSON plus a manifest used for cross-device reconciliation.
- Sync model: Two-way, store-level synchronization with deterministic metadata comparison.

## Storage Model
- Local stores: Core app data stores in IndexedDB.
- Local sync manifest: Tracks per-store local update time, dirty state, last sync status, and cloud revision seen.
- Cloud namespace:
  - Production path: `Ignyos/kap`
  - Dev path: `Ignyos/kap-dev`
- Cloud files:
  - One manifest file (stores metadata/checkpoint/tombstones summary)
  - One file per synced store

## Sync Triggers (Confirmed)
- Post-write debounce: 20 seconds
- Startup: run once when pending local changes exist
- Focus: run when pending changes exist and last attempt is older than 60 seconds
- Reconnect: run when pending changes exist
- Manual fallback: Sync Now button

## Concurrency Model (Confirmed)
- At most one active sync run at a time.
- If triggers arrive during an active run, queue exactly one follow-up run.
- Runs are bounded with timeout protection.

## Sync Run Flow
1. Preconditions:
   - Linked account required
   - Online required
   - Remote adapter available
2. Read remote manifest.
3. Build local payload summary (per-store lastUpdate, recordCount, hash).
4. Build sync plan per store:
   - push, pull, or no-op
5. Apply pulls to local stores.
6. Apply pushes to remote stores.
7. Write remote manifest with updated store metadata.
8. Update local sync manifest and status.

## Status Model (User-Facing)
- `Sync starting...`
- `Sync in progress...`
- `Sync complete`
- `Offline. Changes will sync when reconnected.`
- `Sign in to sync.`
- `Sync failed. Try again.`

## Conflict + Recovery Model
- Store/manifest writes use expected remote revision checks.
- If revision changes before write completes:
  - perform store-level retry with latest revision
  - if still conflicting, rerun full sync cycle (bounded retries + short backoff)
- If run exceeds timeout, fail safely and keep local pending changes.
- Pending state clears only after successful sync completion.

## Safety Rules
- Local edits are never discarded by offline/failed sync attempts.
- Sign-out disconnects cloud sync but preserves local IndexedDB data.
- Sync metadata/tokens are not part of synced domain data.

## Diagnostics Surface
- Settings shows:
  - pending status and blocked reasons
  - last sync time/result
  - retry count and last failure reason
  - manifest summary (dirty stores, mode, remote revision)

## Known Tradeoffs
- Store-level granularity can produce revision races on high-churn multi-device edits.
- Recovery logic reduces deadlocks but may still require rerun under repeated concurrent writes.
- Architecture currently favors resilience and user safety over aggressive real-time convergence.
