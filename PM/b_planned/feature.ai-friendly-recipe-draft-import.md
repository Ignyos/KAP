# AI-Friendly Recipe Draft Import

Working branch: Pending assignment
Production deployment date: Pending deployment

## Purpose
Allow a user to use an external AI tool of their choice to produce a recipe draft file that KAP can import. This provides a path that does not depend on KAP integrating with a particular AI provider.

The recipe use case is saving a recipe from a website or file for personal use, crediting the source URL when provided.

## Confirmed Direction
- KAP's recipe Import should recognize and validate an AI-friendly recipe draft file.
- The draft must not require AI-generated KAP record IDs. KAP handles validation and record IDs locally.
- Recipes and sub-recipes may have no instructions.
- Existing recipe imports and the new draft path need to be considered together; the draft's relationship to the existing `.kap` format is not yet defined.
- Respect site access and known restrictions on automated use. Do not bypass restrictions; successful retrieval alone does not establish permission.
- ID-free import may be useful for other data in the future, such as receipt prices. Those uses, their formats, and their scope are not defined by this task.
- Support an external-AI workflow using a file as the source recipe as well as a website. The user gives the source to their chosen AI tool and imports the resulting draft into KAP; KAP does not necessarily receive the original source file.
- Requested source file types include PDF, images or photos, and plain text; Word files are not offered as a KAP source option. Support and limits depend on the chosen external tool and need clarification.
- Share the AI entry point with the native Gemini workflow. Let users choose a workflow and optionally remember the choice globally; the preference is available in Settings, and the initial choice explains that it can be changed there.

## Prompt and Draft Discussion
- A standard KAP-generated prompt was discussed to request consistent AI behavior and a consistent response format. How users obtain and use such a prompt with an external AI tool remains open.
- The [native Gemini task](../c_in-progress/feature.ai-recipe-from-website.md) contains a proposed ID-free JSON response shape, local mapping, and extraction test. These are possible starting points, not a confirmed contract for this import.
- The proposed extraction behavior is to use the recipe's ingredient list rather than duplicate mentions in the instructions or surrounding text. Genuinely separate ingredient-list entries should not be silently combined; their representation and handling remain open.
- The proposed extraction test would inspect and validate complete responses without saving records, using an authorized public page or an original published test recipe. Full recipe extraction has not yet been validated.

## Open Questions
- What file format, schema, versioning, and identification should the draft use, and what fields are required?
- How should the source URL be provided and retained in an externally produced draft?
- How should the prompt be generated and given to users, and what behavior and response format should it request?
- How should the draft relate to existing `.kap` imports, including preflight and review?
- How should KAP resolve matches, conflicts, missing measurements, and repeated ingredient-list entries before creating records?
- Should native Gemini use the same draft format or share validation and creation logic, and how should the work be sequenced?
- How should file-source guidance and the shared AI entry point work with external tools and the optional global preference?
