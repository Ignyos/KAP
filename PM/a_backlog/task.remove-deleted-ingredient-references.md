# Remove Deleted Ingredient References

Working branch: Pending assignment
Production deployment date: Pending deployment

## Purpose
Prevent instructions from retaining references to ingredients removed from a recipe version.

## Confirmed Direction
- When an ingredient is removed from a recipe, remove references to it from the affected version's instructions.
- Preserve instruction text and references to other ingredients.
- Coordinate with [recipe version creation](../c_in-progress/feature.recipe-version-creation-source.md), which requires imported instruction references to use local ingredients.

## Open Questions
- How should references be handled when the same ingredient appears in multiple entries?
- How should existing references to ingredients that have already been removed be handled?
