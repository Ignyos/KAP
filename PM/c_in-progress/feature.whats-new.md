# What's New Requirements

Working branch: Pending assignment
Production deployment date: Pending deployment

## Status
Future feature; not yet implemented.

## Purpose
Alert returning users to deliberately written announcements about new features when they open the updated app. Routine updates without announcements do not trigger a notice.

## Confirmed Behavior
- Maintain available announcements in a `whats-new.json` file in the repository. The JSON is the source of notice content; no backend is required.
- Removing a notice means it can no longer be shown, including to users who missed it.
- Correcting an existing notice without changing its ID does not show it again to users who dismissed it. A new announcement gets a new ID.
- A first-time visitor sees no notices. All currently available notices are automatically marked dismissed. A visitor whose browser data has been cleared is treated as new.
- A returning visitor sees only the most recent pending notice. Older pending notices are automatically marked dismissed.
- A displayed notice appears in a pop-up and is dismissed by an easy-to-find close button, potentially an X in the upper-right corner.
- Announcements are shown when opening the updated app, not merely when an update becomes available during an existing session.
- Dismissal history is local to each browser instance; different browsers and devices have independent histories.

## Proposed Data and Persistence
- Use a unique UTC timestamp in `YYYYMMDDHHmmss` form as each notice ID. No more than one notice is added in the same second; notices are published in ID order.
- An initial JSON shape is an array of objects with `id`, `type`, `style`, and `message`. The exact shape remains to be finalized. If styling is specified, use predefined allowed classes; retain `type` only if it affects presentation or behavior.
- Keep dismissal state in a settings or metadata store in IndexedDB as a single record holding the most recent dismissed notice ID. Notice content remains in JSON.
- Treat the stored ID as a watermark: IDs at or below it are dismissed. Adding or restoring an older notice after the watermark has passed it will not show it again.
- When several notices are pending for a returning visitor, advance the watermark through the older notices before displaying the newest; advance it through the newest when the user closes it.
- For a new visitor, advance the watermark through the newest available notice without displaying notices. Preserve new-visitor status if the notice file cannot initially be loaded, so this initialization can happen later.
- Dismissal history is not included in backups.

## Implementation Considerations
- Creating an IndexedDB store requires a database version upgrade. The upgrade must distinguish existing databases from newly created ones and preserve that distinction until notice initialization succeeds.
- Include the JSON in the app's offline and release caching strategy. A versioned URL is a possible cache-busting technique, but freshness alone is insufficient: announcements must correspond to the app version running, including during service-worker transitions.
- Follow the [DB Change Deployment Gate Checklist](../../requirements/db-change-deployment-gate-checklist.md) for the database change.

## Open Questions
- What are the final JSON fields, allowed notice styles, and pop-up presentation?
- How should unavailable or invalid notice data and storage failures be surfaced and retried?
- How should simultaneous tabs coordinate displaying and dismissing notices?
- How should the initialization state and watermark be represented in the existing settings or a new metadata store?
- Is the In review folder placement intentional? The document still describes
  an unimplemented feature and has no assigned working branch.

## Work and Validation Notes
- Commit preparation on 2026-12-05 found only this task's relocation from
  In progress to In review; no application implementation changes are candidates.
- No What's New implementation files or announcement references were found in
  the inspected application files. Implementation or successful promotion has
  not been verified.
- `git diff --check` passed. No feature tests were run for this documentation-only change.
- Confirm the intended task status and resolve the open requirements before
  treating this feature as implemented or ready for production.
