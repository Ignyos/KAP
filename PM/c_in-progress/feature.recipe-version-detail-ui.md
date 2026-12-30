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
- What should the details layout and editing interactions be on different screen sizes?
