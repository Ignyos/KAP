# Recipe Version Creation and Source

Working branch: feature/recipe-version-source
Production deployment date: Pending deployment

## Current Status: Paused
- Pause implementation of this task while a ground-up application rewrite and its scope are discussed. No application implementation for this task has started.
- The earlier version-creation design below is retained for discussion; its applicability to a rewritten application has not been decided.
- The working branch descends from the pre-squash AI feature branch, whose history contains removed diagnostic captures. Review ancestry and promotion strategy before merging; no history rewrite or force-push has been authorized.

## Rewrite Discussion
### Confirmed Direction
- Preserve the PM workflow. Discuss and agree on new features and changes before implementing them.
- Remove recipe-to-recipe linking throughout the application.
- For an AI-ingested recipe with a sub-recipe, offer only two choices: create separate recipes without links, or merge them into one recipe.
- Remove ingredient-to-instruction links and their UI. Keep instruction timers.

### Phased Migration Proposal
- Keep the current application at kap.ignyos.com available while developing and evaluating the new version separately.
- The current application could host an export/import converter for the new version; the conversion path could be temporary.
- The new application could live in this repository or another repository and could be hosted separately, for example at kap-v2.ignyos.com.
- Once the user is satisfied with the new version, replace the original deployment. The user suggested deleting the original repository and replacing it with the new one; the exact cutover and retirement process remains open.
- Decide the migration approach later. A rewrite does not require deciding now which existing data to carry forward.

### Open Decisions
- What features, workflows, and data model should the rewritten application retain, change, or remove? In particular, should recipe versions remain?
- What technical architecture, repository, hosting, and isolated testing approach should the new version use?
- How should existing data and backups, including removed links, be handled by the converter and migration?
- What validation, cutover, rollback, and retirement steps are needed before replacing the current application?
- How should the paused task and related backlog tasks be reconciled with the agreed rewrite scope?

## Purpose
Associate Author, Source, Info, Description, and Tags with a recipe version and offer multiple ways to create a new version of an existing recipe.

## Earlier Version-Creation Design
- These decisions were made before the rewrite discussion. Reassess them against the new scope before implementation; the confirmed no-linking direction above supersedes any previous linking requirements.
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
- The earlier design made the AI main result a new version of the current recipe and separately saved sub-recipes new recipes, without overwriting existing versions. Reassess this alongside the decision on whether to retain versions.

## Existing Behavior
- New Version currently copies ingredients and instructions from a selected existing version.
- AI recipe import currently creates recipe-level records and stores Source on the recipe. A website URL is also copied to the recipe description.
- AI recipe import currently stores Author on the recipe.
- Info, Description, and Tags are currently stored on the recipe rather than individual versions.
- Individual .kap recipe imports use the recipe and version IDs from the file; importing into a different existing recipe as a new version needs design.

## Earlier Open Questions
- What are the exact interaction steps for the four creation choices?
- How should .kap import resolve other conflicts when attaching content to the current recipe?
