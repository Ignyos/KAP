# Google Drive Sync v1 Data Contract

## Purpose
Define the v1 storage contract for cloud payloads and local sync metadata so sync can run automatically with low user friction and deterministic behavior.

## Contract Goals
- Keep v1 implementation simple and reliable.
- Support automatic sync while app is active and online.
- Preserve deterministic conflict detection and resolution.
- Provide a migration path to incremental or SQL-backed sync later.

## v1 Remote Storage Shape (Confirmed)
v1 uses one canonical Google Drive payload file per app/environment namespace.

### Top-Level Payload Fields
- `schemaVersion` (number): Payload schema version.
- `appId` (string): Immutable app identifier (for example, `kap`).
- `environment` (string): Environment marker (`prod`, `staging`, `dev`).
- `generatedAt` (ISO datetime): UTC timestamp when payload was generated.
- `checkpoint` (object): Sync checkpoint metadata.
- `storesMeta` (object): Store-level metadata map keyed by store name.
- `stores` (object): Store records keyed by store name.
- `tombstones` (array): Delete records used for cross-device delete propagation.

### Checkpoint Object
- `cloudRevision` (string): Drive file revision/etag seen on read or write.
- `syncRunId` (string): Unique id for the successful sync run that produced this payload.
- `syncedAt` (ISO datetime): UTC timestamp for successful payload write.

### Stores Metadata Object (`storesMeta[storeName]`)
- `lastUpdate` (ISO datetime or null): Most recent `updatedDate` observed in that store snapshot.
- `recordCount` (number): Number of active records in `stores[storeName]`.
- `tombstoneCount` (number): Number of tombstones for that store currently represented.
- `contentHash` (string): Deterministic hash of canonicalized store content for quick change detection.

### Stores Records Object (`stores[storeName]`)
- Array of active records for that store.
- Each record includes:
  - `id` (string)
  - `updatedDate` (ISO datetime)
  - all existing persisted domain fields

### Tombstone Record Shape
- `id` (string): Tombstone record id.
- `storeName` (string): Store where deletion occurred.
- `recordId` (string): Deleted record id.
- `deletedDate` (ISO datetime): Deletion timestamp.

## Local Sync Manifest Store (Confirmed)
Add a local IndexedDB store for per-store sync bookkeeping.

### Store Name
- `syncStoreManifest`

### Manifest Record Shape
- `store` (string, key): Store name.
- `localLastUpdate` (ISO datetime or null): Max local `updatedDate` currently present.
- `cloudLastSeenUpdate` (ISO datetime or null): Last known cloud `storesMeta[store].lastUpdate`.
- `lastSyncedAt` (ISO datetime or null): Last successful sync time for this store.
- `cloudRevision` (string or null): Last known payload revision associated with this store metadata.
- `dirty` (boolean): Whether local writes occurred since last successful sync.
- `lastSyncStatus` (string): `idle`, `pending`, `syncing`, `completed`, `error`, `conflict`.
- `lastError` (string or null): Most recent store-level sync error summary.

## Why Store LastUpdate Alone Is Not Sufficient
A `store -> lastUpdate` dictionary is useful but insufficient by itself because v1 also needs:
- tombstones for delete propagation,
- per-record timestamps for conflict detection,
- cloud revision tracking for stale-write prevention.

## Automatic Sync State Transitions (Per Store)
1. `idle` -> `pending`: local write marks store `dirty = true`.
2. `pending` -> `syncing`: scheduler starts coalesced sync run.
3. `syncing` -> `completed`: merge/write succeeds, `dirty = false`, checkpoint updated.
4. `syncing` -> `conflict`: same-record concurrent change requires conflict handling.
5. `syncing` -> `error`: transport/auth/runtime failure.
6. `error` -> `pending`: retry scheduled or new local write occurs.
7. `conflict` -> `pending` or `completed`: after conflict resolution decision is applied.

## v1 Sync Execution Model
- Automatic triggers: startup, reconnect, focus, and post-edit debounce.
- Coalesced execution: one sync run can process multiple dirty stores.
- Conflict prompting: only for true conflicts under Ask User mode.
- Optional Sync Now: fallback trigger only; not required for normal operation.

## Determinism Rules
- Conflict evaluation must use the same comparison inputs for the same checkpoint and mode.
- Content hashing must use canonical field ordering and stable serialization.
- Checkpoint updates occur only after successful run completion.

## SQL Migration Readiness
This contract maps directly to SQL-based sync later:
- `syncStoreManifest` becomes a sync cursor table.
- `dirty` and `lastSyncStatus` become queue/status fields.
- `tombstones` and `updatedDate` remain compatible with incremental synchronization.
