# Google Drive Sync - Production Cutover Runbook (KAP)

## Purpose
Minimal solo runbook for production cutover.

## Environment Model
- Non-production: `Ignyos KAP Sync POC`
- Production: `Ignyos KAP Sync`

## Steps
1. Complete production Google setup in `Ignyos KAP Sync`:
	- Consent screen, required scopes, verification/submission, production OAuth client, production origin list.
	- For static SPA popup flow, no redirect URI entries are required.
	- Rotate client secret and keep it out of SPA/runtime config.
2. Verify POC and production are isolated:
	- POC credentials are not used in production.
	- Production sync path is `Ignyos/kap` and non-production path is `Ignyos/kap-dev`.
3. Release from repository:
	- Confirm branch is `main`.
	- Run `./build.ps1`.
	- Run `./release.ps1`.
	- Update `RELEASE_NOTES.md` when prompted.
	- Confirm tag push triggers `.github/workflows/release.yml` and GitHub Release is created.
4. Run production smoke tests:
	- Link/sign in with Google on production.
	- Confirm sync uses production config and path `Ignyos/kap`.
	- Confirm sign-out preserves local IndexedDB data.
	- Confirm offline edit then online sync recovery.
5. Save reference details:
	- Production project ID and OAuth client name.
	- Consent-screen status and approved scopes.
	- Production origin list and note that redirect URI entries are intentionally not used.
	- Release tag and GitHub Release URL.

## Stop and Fix If Any Fail
- Google sign-in/link fails in production for intended users.
- Sync reads/writes are not in `Ignyos/kap`.
- Sign-out removes local data.
- Release/tag flow fails and release cannot be validated.

## Recovery Steps
1. Stop cutover activity.
2. Revert production OAuth/client changes made in the cutover attempt.
3. Keep `Ignyos KAP Sync POC` unchanged for continued testing.
4. Fix failed step and rerun this runbook.
