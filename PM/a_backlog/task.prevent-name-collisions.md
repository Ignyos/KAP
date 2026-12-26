# Prevent Name Collisions

Working branch: Pending assignment
Production deployment date: Pending deployment

## Purpose
Ensure that all paths for adding or altering items, units of measure, and other applicable records prevent colliding names.

## Confirmed Direction
- Review creation, editing, import, and other paths that can add or alter names.
- For recipe version .kap imports, collision handling is deferred to this task; that workflow will assume local ingredient names do not collide.
- [Recipe version creation](../c_in-progress/feature.recipe-version-creation-source.md) requires case-insensitive version-name uniqueness within a recipe for all creation and renaming paths.

## Open Questions
- Which record types are in scope, and what constitutes a name collision for each?
- How should existing collisions be identified and resolved without losing data or relationships?
- How should an operation report and resolve a collision?
- How should concurrent operations and imports enforce the same naming rules?
- Should units use a normalized-name index to support case-insensitive lookup and collision prevention, and how should existing collisions be handled before enforcing uniqueness?
