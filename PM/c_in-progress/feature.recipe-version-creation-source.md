# Recipe Version Creation and Source

Working branch: feature/recipe-version-source
Production deployment date: Pending deployment

## Purpose
Associate Source with a recipe version and offer multiple ways to create a new version of an existing recipe.

## Confirmed Direction
- Source belongs to a recipe version, not the recipe as a whole. It is optional, editable free text.
- No preservation or migration of existing developer data is required for this change.
- A website URL is stored as the version's Source, not automatically in the recipe-wide description.
- When creating a version, present four choices with short descriptions, similar to the Add Recipe workflow:
  - **Create manually**
  - **Import a .kap file**
  - **Create with AI**
  - **Copy from current version**
- Copy defaults to the currently displayed version and allows the user to select another existing version.
- A .kap file for a different recipe can be used to create a new version of the current recipe.
- When a .kap or AI import contains recipe-level details, ask the user which imported details to apply to the existing recipe.

## Existing Behavior
- New Version currently copies ingredients and instructions from a selected existing version.
- AI recipe import currently creates recipe-level records and stores Source on the recipe. A website URL is also copied to the recipe description.
- Individual .kap recipe imports use the recipe and version IDs from the file; importing into a different existing recipe as a new version needs design.

## Open Questions
- What are the exact descriptions and interaction steps for the four creation choices?
- What should be copied, including Source, when a version is based on another version?
- How should the imported recipe-level details be presented for selection, and which details can be applied?
- How should .kap import resolve IDs, conflicts, and version naming when attaching content to the current recipe?
- How should AI-created versions handle nested recipes and the existing import choices?
- How should version Source be represented in individual recipe export and import?
