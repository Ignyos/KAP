# Recipe Version Creation and Source

Working branch: feature/recipe-version-source
Production deployment date: Pending deployment

## Current Status: Active
- Continue implementation in the existing application; a ground-up rewrite is not proceeding.
- No application implementation for this task has started.
- The version-creation design below remains the working direction unless a new confirmed decision changes it.
- The working branch descends from the pre-squash AI feature branch, whose history contains removed diagnostic captures. Review ancestry and promotion strategy before merging; no history rewrite or force-push has been authorized.

## Purpose
Associate Author, Source, Info, Description, and Tags with a recipe version and offer multiple ways to create a new version of an existing recipe.

## Version-Creation Design
- Source belongs to a recipe version, not the recipe as a whole. It is optional, editable free text.
- Author belongs to a recipe version, not the recipe as a whole, and is optional.
- Move Info, Description, and Tags to recipe versions in this task. The [recipe version detail UI refactor](../a_backlog/feature.recipe-version-detail-ui.md) is separate work.
- Preserve existing user recipe Info, Description, and Tags by copying their recipe-level values to every existing version. These are shared current values, not recovered historical version-specific values.
- Preserve existing recipe authors in the same way, copying them to every existing version.
- Preserve existing AI recipe sources by copying the stored URL or filename as free text to every existing version. Leave existing descriptions untouched.
- Preserve those details for recipes without a version when their first version is created. Preservation of developer test data is not required.
- Verify backup and restore, including existing backups, and follow the [DB Change Deployment Gate Checklist](../README.md#db-change-deployment-gate-checklist) before deployment.
- A website URL is stored as the version's Source, not automatically in the recipe-wide description.
- When creating a version, present four choices with short descriptions, similar to the Add Recipe workflow:
  - **Create manually** — I'm creating a completely new version of this recipe.
  - **Import a .kap file** — I'm importing a version of `<recipe-name>` from a .kap file.
  - **Create with AI** — Use AI to import a version of `<recipe-name>` from a website or file.
  - **Copy from an existing version** — I have new ideas of how to prepare `<recipe-name>` or I'm developing a recipe and don't want to forget what the original was.
- Version names must be unique within a recipe, ignoring capitalization, for all creation and renaming paths. Leave existing duplicates untouched until edited.
- Copy defaults to the currently displayed version and allows the user to select another existing version.
- When copying a version, copy everything, including ingredients, instructions, Author, Source, Info, Description, and Tags. Users can edit the new version afterward.
- Suggest an editable copy name using Windows-style numbering, such as `Version Name (1)`, `Version Name (2)`, and so on, avoiding existing version names.
- Create manually asks only for the new version name and starts with no ingredients, instructions, Author, Source, Info, Description, or Tags.
- A .kap file for a different recipe can be used to create a new version of the current recipe.
- When importing a .kap file as a version, use the current database's parent recipe ID rather than the file's recipe ID.
- When importing a new version, keep the current parent recipe and its recipe-level details, including its name.
- Match imported ingredient names to existing database ingredients using case-insensitive exact names and use the matching local ingredients. Create a local ingredient when no match exists.
- Assume local ingredient names do not collide for this import. [Prevent name collisions](../a_backlog/task.prevent-name-collisions.md) covers collision prevention across item and other naming paths.
- Generate a new local version ID for a .kap file imported as a new version.
- Offer the imported recipe name, imported version name, or a user-entered version name. Default the user-entered name to the .kap filename.
- The imported recipe name is only a naming suggestion; it does not determine or rename the local parent recipe.
- Include unit names in .kap exports. Automatically reuse a unit only when its name has a clear case-insensitive match in the local database; do not match automatically on abbreviation alone. Otherwise let the user select or create a unit, or leave it unspecified.
- Update the .kap format as needed to carry version-level Author, Source, Info, Description, and Tags. Compatibility with existing .kap files is not required; no users have used the format yet.
- Preserve separate ingredient entries during import.
- When importing a .kap file, ask the user whether to use the file's stored Source, the .kap filename, or no Source. Offer the stored Source when it is present.
- Populate new versions with version-level details supplied by AI or .kap imports.
- For an AI-created version, ask for the version name after extraction and prefill an editable suggestion with the AI-identified recipe name.
- The AI main result should create a new version of the current recipe; sub-recipes should be saved as separate recipes. Do not overwrite existing versions.

## Existing Behavior
- New Version currently copies ingredients and instructions from a selected existing version.
- AI recipe import currently creates recipe-level records and stores Source on the recipe. A website URL is also copied to the recipe description.
- AI recipe import currently stores Author on the recipe.
- Info, Description, and Tags are currently stored on the recipe rather than individual versions.
- Individual .kap recipe imports use the recipe and version IDs from the file; importing into a different existing recipe as a new version needs design.

## Open Questions
- What are the exact interaction steps for the four creation choices?
- How should .kap import resolve other conflicts when attaching content to the current recipe?
