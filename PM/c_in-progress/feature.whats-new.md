# What's New Requirements

Working branch: feature/whats-new
Production deployment date: Pending deployment

## Status
Implementation in progress.

## Purpose
Alert returning users to deliberately written announcements about new features when they open the updated app. Routine updates without announcements do not trigger a notice.

## Confirmed Behavior
- Maintain available announcements in a `whats-new.json` file in the repository. The JSON is the source of notice content; no backend is required.
- Removing a notice means it can no longer be shown, including to users who missed it.
- Correcting an existing notice without changing its ID does not show it again to users who dismissed it. A new announcement gets a new ID.
- A first-time visitor sees no notices. All currently available notices are automatically marked dismissed. A visitor whose browser data has been cleared is treated as new.
- A returning visitor sees only the most recent pending notice. Older pending notices are automatically marked dismissed.
- Notices use a consistent, single-line in-layout banner rather than a blocking pop-up. Its close button is fixed on the right; closing it dismisses that specific notice from future display.
- The banner is sticky below the header and stays visible until closed. If its text overflows, wait three seconds and then scroll the title and message in a seamless repeating loop.
- Honor reduced-motion settings by showing only the text that fits without animation. When text overflows, icons help users navigate it.
- The notice type defines its color and animation behavior. `new-feature` uses a blue color theme and the three-second delay and overflow scrolling described above.
- Each notice has a required title with a different text color, followed by its message. Both scroll together when the text overflows.
- The system supports different message types; the first is a new-feature message.
- Clicking the banner itself does nothing. Only its close button closes it; other actions can be revisited if a need arises.
- Titles and messages are plain text.
- The JSON is an array of objects with `id`, `type`, `title`, and `message`. The first type is `new-feature`.
- Notice records are not attached to application versions. Returning users may see the most recent pending notice even after missing multiple updates.
- The initial announcement file is empty.
- Use a new IndexedDB metadata store for notice initialization state and the last dismissed notice ID.
- Announcements are shown when opening the updated app, not merely when an update becomes available during an existing session.
- Dismissal history is local to each browser instance; different browsers and devices have independent histories.
- Coordinating notice display and dismissal across simultaneous tabs is out of scope.
- Do not show the user an error when notice data cannot be loaded or is invalid, or when dismissal state cannot be saved. Retry on the next app opening.

## Proposed Data and Persistence
- Use a unique UTC timestamp in `YYYYMMDDHHmmss` form as each notice ID. No more than one notice is added in the same second; notices are published in ID order. Only the notice with the most recent timestamp is displayed.
- Keep notice content in JSON and dismissal state in IndexedDB.
- Treat the stored ID as a watermark: IDs at or below it are dismissed. Adding or restoring an older notice after the watermark has passed it will not show it again.
- When several notices are pending for a returning visitor, advance the watermark through the older notices before displaying the newest; advance it through the newest when the user closes it.
- For a new visitor, advance the watermark through the newest available notice without displaying notices. Preserve new-visitor status if the notice file cannot initially be loaded, so this initialization can happen later.
- Dismissal history is not included in backups.

## Implementation Considerations
- Creating an IndexedDB store requires a database version upgrade. The upgrade must distinguish existing databases from newly created ones and preserve that distinction until notice initialization succeeds.
- Follow the [DB Change Deployment Gate Checklist](../../requirements/db-change-deployment-gate-checklist.md) for the database change.

## Out of Scope for Now
- Notice retention policy and offline behavior. If a retention policy is needed
  to avoid errors, plan for it separately.

## Open Questions
- What colors and animation behavior should be defined for future notice types?

## Current Implementation
- Database version 12 creates a metadata record that distinguishes new and
  returning visitors and stores the dismissed-notice watermark. This metadata
  is excluded from backup exports.
- The `docs/whats-new.json` file accepts `new-feature` records with
  unique UTC timestamp IDs in `YYYYMMDDHHmmss` form and plain-text titles and messages.
  Unsupported types and invalid records are rejected. It currently contains
  temporary test notices; remove them before production.
- The banner uses the blue theme, seamlessly repeats overflowing text after
  three seconds, and provides overflow navigation when reduced motion is requested.
- The notice file is fetched from the network on app opening; offline notice
  support and a retention policy are not implemented.

## Work and Validation Notes
- On 2026-12-07, 10 notice tests passed. An isolated browser check verified
  the loop boundary, reduced-motion navigation, and resizing from overflow to
  a fully visible notice.
- The merge from `dev` retains both temporary test notices with the required
  titles and their existing IDs. Remove the notices before production.
- Merge validation passed 46 of 47 notice, release-sync, and PM workflow tests.
  One PM workflow test fails because `dev` changed its choice labels without
  updating that test's expected text.
- On 2026-12-06, the temporary notice text and ID were updated for testing.
  Its ID, `20261208235233`, is later than the current UTC time at commit
  preparation. Dismissing it can suppress notices with earlier IDs; review the
  timestamp and remove the test notice before production.
- The eight `tests\whats-new.test.js` tests passed, and the notice JSON passed
  a shape check during this commit preparation. This did not verify the updated
  notice in a browser.
- On 2026-12-06, 24 notice, item, import, unit-selection, and release-sync
  tests passed. Browser checks on an isolated local origin covered a fresh
  database, a version 11 upgrade preserving an item, dismissal, sticky layout,
  delayed scrolling, and reduced-motion overflow navigation.
- These checks do not replace the production backup, restore, full migration
  smoke tests, or rollback validation required by the deployment gate.
- Commit preparation on 2026-12-05 found only this task's relocation from
  In progress to In review; no application implementation changes are candidates.
- At that time, no What's New implementation files or announcement references
  were found in the inspected application files.
- `git diff --check` passed. No feature tests were run for this documentation-only change.
- Production deployment remains pending. Complete the database deployment gate,
  including backup, restore, migration smoke tests, and rollback validation,
  before release.
