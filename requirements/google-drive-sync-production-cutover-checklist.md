# Google Drive Sync - Production Cutover Checklist (KAP)

## Purpose
Solo checklist for moving KAP Google Drive sync to production.

## Status
- Target cutover date: 2026-07-11
- Current status: In Progress

## Confirmed Environment Model
- [x] Non-production Google Cloud project remains `Ignyos KAP Sync POC`.
- [x] Production Google Cloud project is `Ignyos KAP Sync`.
- [x] Developer/testing pipeline remains in the non-production project for future work.

## 1) Production Google Setup (`Ignyos KAP Sync`)
- [x] Create or select production Google Cloud project `Ignyos KAP Sync`.
- [x] Enable Google Drive API and required Google Identity/OAuth API surfaces.
- [x] Configure consent screen branding/contact for production usage.
- [x] Confirm only required scopes are requested (least privilege).
- [ ] Complete Google verification/submission steps for non-test users.
- [x] Create production web OAuth client.
- [x] Add production authorized JavaScript origin: `https://kap.ignyos.com`.
- [x] For static SPA popup flow, no redirect URI entries are required.
- [ ] Rotate OAuth client secret and keep it out of SPA/runtime config.
- [x] Confirm production namespace path: `Ignyos/kap`.

## 2) Keep POC Isolated (`Ignyos KAP Sync POC`)
- [ ] Keep POC OAuth/client config scoped to non-production origins only.
- [ ] Confirm POC credentials are not used by production config.
- [x] Confirm non-production namespace path is separate from production: `Ignyos/kap-dev` vs `Ignyos/kap`.

## 3) Release From Repo
- [ ] Confirm release is executed from `main` (`release.ps1` only performs commit/tag/push flow on `main`).
- [ ] Run `./build.ps1` and confirm validation passes.
- [ ] Run `./release.ps1` from `main`.
- [ ] Update `RELEASE_NOTES.md` when prompted.
- [ ] Confirm release tag is created and pushed.
- [ ] Confirm tag push triggers `.github/workflows/release.yml`.
- [ ] Confirm GitHub Release is created.

## 4) Production Smoke Test
- [ ] In production app, link/sign in with Google successfully.
- [ ] Confirm sync uses production project configuration.
- [ ] Confirm sync path is `Ignyos/kap`.
- [ ] Confirm sign-out preserves local IndexedDB data.
- [ ] Confirm offline edit then online sync recovery works.

## 5) Save Final Reference Info
- [ ] Record production project ID and OAuth client name.
- [ ] Record consent-screen status and approved scopes.
- [ ] Record final production origin list and note that redirect URI entries are intentionally not used for SPA popup flow.
- [ ] Record release tag and GitHub Release URL.

## Remaining Required Decisions
- [x] Redirect URI entries are intentionally not used for static SPA popup flow.
- [ ] Confirm where production secret/config values are stored and rotated.
