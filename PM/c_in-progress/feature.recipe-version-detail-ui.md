# Recipe Version Detail UI

Working branch: feature/recipe-version-detail-ui
Production deployment date: Pending deployment

## Purpose
Make the selected recipe version and its details easier to find while keeping ingredients and instructions immediately accessible.

## Confirmed Direction
- The recipe name visually ties its versions together.
- Info, Description, and Tags belong to the selected recipe version.
- Keep the version selector visible near the recipe name, with access to creating a new version.
- Show a compact summary of populated version details and provide a More details control for the description, source, full info, tags, and editing.
- Switching versions updates the displayed summary and details.
- Keep ingredients and instructions readily accessible without requiring users to fill in optional details.

## Related Work
- [Recipe version creation and Source](../c_in-progress/feature.recipe-version-creation-source.md) covers version-specific Source and new-version workflows.
- The related task also covers moving Info, Description, and Tags to versions and preserving existing user recipe values.

## Open Questions
- How should version-specific details be represented in recipe imports, exports, and version copies?
- The details layout and editing interactions are confirmed for desktop and responsive mobile; review final import/export behavior separately.

## Implementation Notes
- Added a visible version selector and `+ New version` control above the details block.
- Replaced the old four-tab details card with a compact summary and `More details` / `Less details` control.
- Kept Description, Information, and Tags editing available inside the expanded details block.
- Existing ingredients and instructions remain outside and below the details block.

## Validation
- Local browser test passed for recipe creation, version switching controls, details collapse/expand, compact servings summary, and new-version creation.
- Local 390px viewport test passed without horizontal overflow; the version controls wrap and details remain readable.
- JavaScript syntax check passed.
- Repository test suite passed with 119 tests.
