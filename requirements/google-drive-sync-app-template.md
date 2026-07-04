# Google Drive Sync App Template

## Purpose
Use this template to onboard a single app/subdomain into the Ignyos Google Drive sync pattern.

## App Identity
- App name: <APP_NAME>
- App identifier (immutable): <APP_ID>
- Production origin: https://<SUBDOMAIN>.ignyos.com
- Environment origins:
  - Dev: <DEV_ORIGIN>
  - Staging: <STAGING_ORIGIN>

## Hosting Model
- App type:
  - [ ] SPA only
  - [ ] PWA
- Notes on service worker/background behavior (if PWA):
  - <PWA_NOTES>

## OAuth Configuration
- Google Cloud project: <GCP_PROJECT_NAME>
- OAuth client ID name: <OAUTH_CLIENT_NAME>
- Authorized JavaScript origins:
  - https://<SUBDOMAIN>.ignyos.com
  - <OTHER_ORIGINS>
- Authorized redirect URIs:
  - <REDIRECT_URI_1>
  - <REDIRECT_URI_2>
- Requested scopes (least privilege):
  - <SCOPE_1>
  - <SCOPE_2>
- Scope justification summary:
  - <SCOPE_JUSTIFICATION>

## Data Isolation Contract
- Cross-app data sharing:
  - [x] Not allowed
- Drive namespace root: IgnyosApps
- App namespace path:
  - IgnyosApps/<APP_ID>/prod
  - IgnyosApps/<APP_ID>/staging
  - IgnyosApps/<APP_ID>/dev
- Isolation guardrails:
  - [ ] App cannot read outside app namespace.
  - [ ] App cannot write outside app namespace.
  - [ ] Payload includes app identifier and environment marker.

## Synced Data Definition
- Core stores/domains included in sync:
  - <SYNCED_DOMAIN_1>
  - <SYNCED_DOMAIN_2>
  - <SYNCED_DOMAIN_3>
- Explicit exclusions:
  - Device-local UI state
  - Transient runtime state
  - Session/auth token material
  - <OTHER_EXCLUSIONS>

## Conflict and Sync Policy
- Sync mode in v1:
  - [x] Automatic by default when app is active and connected
- Default conflict mode:
  - [x] Ask User
- Additional conflict modes:
  - [x] Prefer Local
  - [x] Prefer Cloud
- Ask User prompt behaviors:
  - [ ] Show record context in user-readable terms.
  - [ ] Provide Local and Cloud choices.
  - [ ] (Optional) Apply-to-all conflicts in current run.
- Offline sync behavior:
  - [ ] Local edits always allowed.
  - [ ] Auto-sync attempt while offline shows non-destructive feedback.

## Local Storage and Sign-Out Policy
- Local persistence engine:
  - [x] IndexedDB
- Sign-out behavior:
  - [x] Disconnects cloud account
  - [x] Preserves local data
- Relink behavior with different account:
  - <RELINK_RULES>

## User Experience Contract
- Settings sync section includes:
  - [ ] Account status
  - [ ] Sign in / Link account
  - [ ] Sync now (optional fallback)
  - [ ] Conflict mode selector
  - [ ] Sign out
- Unsynced indicator locations:
  - <INDICATOR_LOCATIONS>
- Sync status messages:
  - [ ] In progress
  - [ ] Completed
  - [ ] Offline/unavailable
  - [ ] Conflicts require review

## Payload and Checkpoint Contract
- Payload schema version: <SCHEMA_VERSION>
- Checkpoint fields:
  - <CHECKPOINT_FIELD_1>
  - <CHECKPOINT_FIELD_2>
- Determinism rule:
  - [ ] Same local/cloud state + mode produces same merge result.
- Idempotency rule:
  - [ ] Re-running same sync inputs does not duplicate writes.

## Validation Plan
- Single-device validation:
  - [ ] Sign in success and status render.
  - [ ] Sign out keeps local data.
  - [ ] Unsynced indicator sets on local edits.
- Two-device validation:
  - [ ] Non-conflicting edits merge correctly.
  - [ ] Same-record edits trigger conflict behavior.
  - [ ] Each conflict mode behaves as expected.
- Offline validation:
  - [ ] Offline local edits persist.
  - [ ] Offline sync attempt is safe and informative.
  - [ ] Online retry reconciles pending changes.

## Operations and Governance
- Change-control required for:
  - [ ] Scope changes
  - [ ] OAuth origin/redirect changes
  - [ ] Namespace convention changes
- Observability metrics:
  - [ ] Sync success rate
  - [ ] Conflict rate
  - [ ] Offline sync attempt rate
- Release readiness:
  - [ ] Privacy/policy text updated
  - [ ] Rollback plan documented

## Implementation Status
- Planning:
  - [ ] Complete
- Auth foundation:
  - [ ] Complete
- Sync state tracking:
  - [ ] Complete
- Automatic sync engine:
  - [ ] Complete
- Conflict UX:
  - [ ] Complete
- Validation:
  - [ ] Complete
- Release notes:
  - [ ] Complete

## Notes
- This template enforces strict per-app isolation and assumes no Drive-based cross-app sharing.
- If cross-app sharing is ever needed, use a private backend API and database architecture.
