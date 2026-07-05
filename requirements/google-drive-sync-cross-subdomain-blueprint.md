# Google Drive Sync - Cross-Subdomain Blueprint

## Purpose
Define a reusable Google-login and Google-Drive sync pattern for multiple SPA apps under ignyos.com, with strict app isolation and no cross-app data sharing.

## Confirmed Constraints
- Apps are hosted on subdomains of ignyos.com (for example: kap.ignyos.com, scorekeeper.ignyos.com).
- Not all apps are PWAs; pattern must work for both SPA-only and PWA apps.
- Apps must not share application data with each other.
- If future cross-app data integration is needed, it should use a private database and API rather than Drive.

## Architectural Principles
1. Keep one shared governance layer and separate app execution boundaries.
2. Use automatic sync-first patterns that work identically for SPA and PWA apps when the app is active.
3. Keep each app's cloud data physically and logically isolated.
4. Use least-privilege OAuth scopes per app.
5. Keep local storage and sync lifecycle independent per subdomain.

## Recommended OAuth and Cloud Project Topology
1. Use one Google Cloud project for organizational governance.
2. Use one OAuth client ID per subdomain app.
3. Register each app origin explicitly in OAuth configuration.
4. Maintain one consent-screen brand, with app-specific scope descriptions where needed.
5. Manage scope additions through change control because changes can affect review status.

## Data Isolation Model (Required)
1. Use one Drive namespace per app.
2. Recommended namespace convention:
   - Root folder: IgnyosApps
   - App folder: <app-id>
   - Environment folder: prod | staging | dev
3. Example path model:
   - IgnyosApps/kap/prod
   - IgnyosApps/scorekeeper/prod
4. Do not allow app code to read or write outside its assigned namespace.
5. Keep payload schema and checkpoints independent per app.

## App Identity and Naming Conventions
1. Define stable app identifiers not tied to marketing labels.
2. Suggested identifiers:
   - kap
   - scorekeeper
3. Keep identifiers immutable once production sync data exists.
4. Include app identifier in sync payload metadata.

## Shared Sync Core + App Adapter Pattern
1. Shared Sync Core (reusable across apps):
   - Google sign-in orchestration.
   - Sync state tracking (pending changes, checkpoint, last status).
   - Conflict mode policy engine.
   - Sync summary and error taxonomy.
2. App Adapter (implemented by each app):
   - Domain store inclusion map.
   - Payload serializer/deserializer.
   - Record identity and merge rules.
   - App-specific user-facing text.

## Conflict and Offline Strategy (Cross-App Standard)
1. Standard default conflict mode: Ask User.
2. Standard optional conflict modes:
   - Prefer Local
   - Prefer Cloud
3. Standard offline behavior:
   - Local edits always allowed.
   - Automatic sync attempts while offline return informative, non-destructive feedback.
4. Standard unsynced indicator behavior:
   - Set on local edits.
   - Cleared on successful sync completion.

## SPA vs PWA Compatibility Guidance
1. Core automatic sync triggers should not depend on service worker APIs.
2. PWA-only capabilities (such as background sync) should be optional enhancements.
3. All required v1 automatic sync behaviors must work in standard SPA browser contexts when the app is open.

## Security and Compliance Guardrails
1. Never share tokens between subdomain apps.
2. Persist only minimal account linkage metadata required for UX.
3. Keep auth/session secrets out of synced payload data.
4. Use least-privilege scopes per app.
5. Maintain centralized policy documentation for privacy and data handling.

## Operations and Release Governance
1. Treat OAuth and scope changes as production infrastructure changes.
2. For KAP environment governance, keep development/staging in the existing non-production project (`Ignyos KAP Sync POC`) and keep production in a separate project (`Ignyos KAP Sync`).
3. Keep a reusable developer pipeline in the non-production project for future feature and onboarding work.
4. Require review for:
   - New app OAuth client creation.
   - Scope changes.
   - Namespace/path convention changes.
5. Track per-app dashboards:
   - Sync success rate.
   - Conflict rate.
   - Offline sync attempt rate.
6. Keep rollback guidance per app release.

## New Subdomain App Onboarding Checklist
- [ ] Assign immutable app identifier.
- [ ] Create OAuth client for subdomain origin.
- [ ] Register authorized origins and redirect URIs.
- [ ] Allocate app-specific Drive namespace path.
- [ ] Implement app adapter for synced stores and merge rules.
- [ ] Integrate shared sync core and conflict settings UI.
- [ ] Add unsynced indicator and sync status messaging.
- [ ] Validate two-device automatic sync end-to-end.
- [ ] Validate offline edit and recovery flow.
- [ ] Publish/update app-specific privacy text.

## Out of Scope for This Blueprint
- Cross-app data sharing via Drive.
- Shared record models across different app domains.
- Automatic background sync standardization.
- Private backend API design for cross-app integration.

## Open Questions
- Should each app use separate OAuth consent-screen app names or a unified Ignyos product name?
- Should conflict prompts include an apply-to-all option as a shared standard in v1?
