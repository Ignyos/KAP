# Recipe Version Detail UI

Working branch: feature/recipe-version-detail-ui-promotion
Production deployment date: Pending deployment

## Purpose
Make the selected recipe version and its details easier to find while keeping ingredients and instructions immediately accessible.

## Confirmed Direction
- The recipe name visually ties its versions together.
- Info, Description, and Tags belong to the selected recipe version.
- Keep the version selector visible near the recipe name, with access to creating a new version.
- A newly created recipe's first version initially uses the recipe name.
- Show version name and optional notes with visible labels in the expanded details area; omit the redundant summary.
- Switching versions updates the displayed details.
- Keep ingredients and instructions readily accessible without requiring users to fill in optional details.

## Related Work
- The separate Recipe Version Creation and Source task covers version-specific Source and new-version workflows.
- The related task also covers moving Info, Description, and Tags to versions and preserving existing user recipe values.

## Open Questions
- How should version-specific details be represented in recipe imports, exports, and version copies?
- The details layout and editing interactions are confirmed for desktop and responsive mobile; review final import/export behavior separately.

## Implementation Notes
- Added a visible version selector and `+ New version` control above the details block.
- Replaced the old four-tab details card with a chevron accordion control and a labeled version details section.
- The details header uses a left-aligned chevron-only accordion control, the version selector next to it, and a right-aligned `+ Version` action; the extra `Version` label was removed.
- Kept Description, Information, and Tags editing available inside the expanded details block.
- Existing recipe-level author and source remain visible when present; version-level storage is separate work.
- The Tags section uses a right-aligned `+ Tag` action, searchable picker, removable tag pills, and a `No tags` empty state.
- The expanded details area restores version name, note, clone, and delete controls.
- Existing ingredients and instructions remain outside and below the details block.
- The Batch Size heading and note match the adjacent section headings and empty-state text.

## Validation
- Local browser test passed for recipe creation, version switching controls, details collapse/expand, and new-version creation.
- Local 390px viewport test passed without horizontal overflow; the version controls wrap and details remain readable.
- Verified the compact header at 390px: no `Version` label, right-aligned `+ Version`, and an icon-only accordion chevron with no padding.
- Browser-tested tag creation, search, reuse, removal, and Escape dismissal; checked picker positioning at 320px and desktop width.
- Browser-tested version rename, note editing, clone navigation, historical-version deletion, and collapse behavior on an isolated local origin.
- Browser-tested that a manually created recipe's first version uses the recipe name; focused tests also cover AI-created recipes and preservation of existing version names.
- Browser-tested the labeled version fields and summary-free expanded and collapsed layouts on an isolated local origin.
- Focused version-detail regression tests cover editing, errors, clone and delete actions, cancellation, selection, and the absence of the redundant summary.
- JavaScript syntax check passed.
- All 62 application regression tests passed on the clean promotion branch.
- Repository test suite passed with 119 tests on the original feature branch.
