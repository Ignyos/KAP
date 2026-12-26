# Recipe Version Creation and Source

Working branch: feature/recipe-version-source
Production deployment date: Pending deployment

## Purpose
Associate Author, Source, Info, Description, and Tags with a recipe version and offer multiple ways to create a new version of an existing recipe.

## Confirmed Direction
- Source belongs to a recipe version, not the recipe as a whole. It is optional, editable free text.
- Author belongs to a recipe version, not the recipe as a whole, and is optional.
- Move Info, Description, and Tags to recipe versions in this task. The [recipe version detail UI refactor](../a_backlog/feature.recipe-version-detail-ui.md) is separate work.
- Preserve existing user recipe Info, Description, and Tags by copying their recipe-level values to every existing version. These are shared current values, not recovered historical version-specific values.
- Preserve existing recipe authors in the same way, copying them to every existing version.
- Preserve those details for recipes without a version when their first version is created. Preservation of developer test data is not required.
- Verify backup and restore, including existing backups, and follow the [DB Change Deployment Gate Checklist](../README.md#db-change-deployment-gate-checklist) before deployment.
- A website URL is stored as the version's Source, not automatically in the recipe-wide description.
- When creating a version, present four choices with short descriptions, similar to the Add Recipe workflow:
  - **Create manually**
  - **Import a .kap file**
  - **Create with AI**
  - **Copy from current version**
- Version names must be unique within a recipe, ignoring capitalization, for all creation and renaming paths. Leave existing duplicates untouched until edited.
- Copy defaults to the currently displayed version and allows the user to select another existing version.
- When copying a version, copy everything, including ingredients, instructions, Author, Source, Info, Description, and Tags. Users can edit the new version afterward.
- Create manually lets the user select ingredients, instructions, Author, Source, Info, Description, and Tags to copy from an existing version before editing the new version. All choices start unchecked, so the user can also copy nothing and start empty.
- A .kap file for a different recipe can be used to create a new version of the current recipe.
- When importing a .kap file as a version, use the current database's parent recipe ID rather than the file's recipe ID.
- Match imported ingredient names to existing database ingredients using case-insensitive exact names and use the matching local ingredients. Create a local ingredient when no match exists.
- Assume local ingredient names do not collide for this import. [Prevent name collisions](../a_backlog/task.prevent-name-collisions.md) covers collision prevention across item and other naming paths.
- Generate a new local version ID for a .kap file imported as a new version.
- Offer the imported recipe name, imported version name, or a user-entered version name. Default the user-entered name to the .kap filename.
- Include unit names in .kap exports. Match imported units to clear local equivalents; otherwise let the user select or create a unit, or leave it unspecified.
- Update the .kap format as needed to carry version-level Author, Source, Info, Description, and Tags. Compatibility with existing .kap files is not required; no users have used the format yet.
- Map instruction ingredient references to the local ingredients chosen during import; do not retain unresolved foreign IDs. Preserve separate ingredient entries.
- When importing a .kap file, ask the user whether to use the file's stored Source, the .kap filename, or no Source. Offer the stored Source when it is present.
- Populate new versions with version-level details supplied by AI or .kap imports.
- For an AI-created version, keep the existing choices for detected sub-recipes: save separately with an optional link, combine with the parent, or use the prepared ingredient when identified. The main result becomes a new version of the current recipe; separately saved sub-recipes become new recipes. Do not overwrite existing versions.
- When a .kap or AI import contains details that remain recipe-level, ask the user which imported details to apply to the existing recipe. Author, Source, Info, Description, and Tags are version-level, not recipe-level.

## Existing Behavior
- New Version currently copies ingredients and instructions from a selected existing version.
- AI recipe import currently creates recipe-level records and stores Source on the recipe. A website URL is also copied to the recipe description.
- AI recipe import currently stores Author on the recipe.
- Info, Description, and Tags are currently stored on the recipe rather than individual versions.
- Individual .kap recipe imports use the recipe and version IDs from the file; importing into a different existing recipe as a new version needs design.

## Open Questions
- What are the exact descriptions and interaction steps for the four creation choices?
- How should the imported recipe-level details be presented for selection, and which details can be applied?
- How should .kap import resolve other conflicts when attaching content to the current recipe?
