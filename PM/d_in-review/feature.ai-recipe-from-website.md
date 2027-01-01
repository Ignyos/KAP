# Save a Recipe from a Website or File for Personal Use

Working branch: feature/ai-recipe-import-follow-up
Production deployment date: Pending deployment

## Current Status
- The native Gemini workflow is a working development preview. Settings now supports one-session keys and optional password-encrypted key storage in IndexedDB, with unlock, lock, replacement, removal, and setup/privacy guidance. The shared entry point and external-AI workflow remain outstanding.
- Saved keys use AES-GCM-256 with a PBKDF2-SHA-256 password-derived key and a random salt and IV. The password is not retained; the encrypted key is kept in a separate IndexedDB database. These implementation details do not replace the still-open client-side key security assessment.
- Model selection, Gemini access from the production origin, and the client-side key security assessment remain open.
- Commit `b919022` updates the quantity prompt to request a valid source-supported amount and preserve other alternatives in the ingredient description. In live tests with an authorized source, "Salt and pepper to taste" imported as the ingredient "Salt and pepper" with "to taste" in its note, and "4-5 mini cucumbers, sliced" imported with quantity `4` and note "sliced (use 5 if you prefer)." The change was merged into `dev` in PR #12 on 2027-01-01.

## Purpose
Allow users to save a recipe from a website or file for personal use, using AI to extract the recipe details and retaining the source URL when provided.

## Related Work
- [AI-friendly recipe draft import](../b_planned/feature.ai-friendly-recipe-draft-import.md) covers a provider-independent file produced with an external AI tool and imported into KAP without requiring AI-generated record IDs.
- Whether Gemini should use that draft format or share its validation and creation logic remains open. This task retains the previously agreed native Gemini requirements; the draft import's review flow has not been decided.

## Requirements
- Add an option to the add recipe workflow to save a recipe from a website for personal use, using AI to extract its details.
- Offer a file as an alternative recipe source for native Gemini and the external-AI workflow. The requested file types are PDF, images or photos, and plain text; do not offer Word files as a source option. Provider support and handling for each type need verification.
- Use a common entry point for AI features regardless of workflow. Let users choose the native Gemini or external-AI workflow and optionally remember their choice as a global preference.
- Provide the workflow preference in Settings. When users first choose a workflow, explain that they can change their preference in Settings.
- Start with Google Gemini, using the provider to retrieve the website.
- Development feasibility has been established with a working preview; assess client-side key security before production.
- Choose one Gemini model after testing URL-context support, extraction quality, availability, and cost.
- For a website, send Gemini the website URL, the expected JSON response shape, and the existing tag list; for a file, send the selected source content instead of the URL. Do not send other existing local KAP data. The development preview also sends unit names and abbreviations for matching; whether to retain this for production remains open.
- Generate the prompt in KAP from a standard template that specifies the expected AI behavior and response format, using the selected source and existing tag list as inputs.
- Request ingredient quantities, units, descriptions, and optional status; prep, cook, and additional time; servings; yield; and instruction timers when available.
- For a source quantity that cannot be entered directly, instruct Gemini to select a valid source-supported amount when available and preserve the original alternatives in the ingredient note alongside existing notes.
- Base the JSON response on the recipe name; ingredients with name, quantity value and text, unit, description, and optional status; ordered instructions with text and optional timer in seconds; recipe times in minutes, servings, yield; and tag names. Represent missing optional values as null or empty.
- Check Gemini's retrieval metadata when available rather than relying only on generated text.
- Instruct Gemini to extract details from the page, leave unavailable values empty rather than inventing them, and report when it cannot retrieve or identify a recipe. It may suggest tags based on the recipe.
- Preserve meaningful sub-recipe names; where a name is generic, a more descriptive name may use its ingredients or other source-supported context without inventing details.
- Validate the response before creating records.
- Allow Gemini to suggest new tags as well as use existing tags.
- Automatically apply suggested existing tags and create and apply suggested new tags.
- Match suggested tags to existing tags by case-insensitive exact name; ask the user to choose if multiple tags match.
- Generate record IDs in KAP after receiving the response rather than asking Gemini to provide them.
- The user supplies their own Gemini API key.
- Offer optional encrypted storage of the API key in IndexedDB, protected by a user-entered password.
- Keep the decrypted API key in memory for the session after unlocking, without retaining the password, and provide an explicit Lock option.
- Lock the key when the app or tab closes; do not automatically lock it for inactivity.
- Allow a key to be used for one session without saving it, and allow a saved key to be replaced or removed.
- If the storage password is forgotten, allow the user to remove the encrypted key and enter their API key again.
- Provide Gemini settings for key setup, locking, replacement, and removal. When recipe creation starts without an unlocked key, prompt for a one-session key or to unlock a saved key, with a link to setup guidance.
- Help users set up their API key and understand that Gemini usage is separate from the free KAP application and may incur provider charges.
- Explain the privacy implications during setup and keep the guidance available afterward.
- Explain that the selected website URL or file content and the existing tag list are sent to Google.
- Provide in-app guidance linking to Google's API-key setup and pricing information, including its free tier, possible charges, and tier-dependent data terms.
- Show actionable errors without displaying the API key.
- Save the generated recipe in IndexedDB without a general review step; users can edit it afterward using the existing recipe workflow. Prompt for authorship when unidentified and for choices about detected sub-recipes before saving.
- When a website is the source, save its URL in the recipe description.
- If the website cannot be retrieved, show an error and let the user retry or cancel rather than creating a recipe.
- If required recipe data is missing or invalid, show an error and create nothing.
- Require a recipe name and at least one ingredient before creating the main recipe. The main recipe and sub-recipes may have no instructions.
- Favor best-effort extraction with few required fields.
- Before saving, alert the user to missing ingredient quantities or units and allow them to supply the missing information, skip individual entries, or skip all. Quantities and units are optional.
- If an entered quantity is not numeric, let the user correct it or confirm it is non-specific and either add the text to the ingredient note or leave the quantity blank. Preserve any existing ingredient note and prior import choices.
- Match generated ingredient names to existing items case-insensitively; create a new item when no exact match exists.
- Preserve separate ingredient entries when their names repeat.
- Match generated units to existing unit names or abbreviations; create a unit when there is no match.
- Ask the user to supply or confirm the details of an unfamiliar unit before creating it.
- If an ingredient or unit matches multiple local records, ask the user to choose the correct record or cancel.

## Development Feasibility
- A local browser test called Gemini 3.5 Flash-Lite directly using a user-supplied key and URL context. The API returned responses, confirming browser access from localhost for this test.
- Gemini reported successful retrieval for two tested pages and retrieval errors for two others. One successful page was identified as a recipe; the other was not. The cause of the retrieval errors is unknown.
- A later localhost extraction test returned a response that passed the proposed shape validation and reported successful retrieval. It produced 11 missing-unit warnings and one missing-quantity warning. The user observed that the source contained a nested stock recipe and that the extraction combined its ingredients with the main recipe and its instructions into one step.
- Permission for automated use of the page used in that extraction has not been confirmed. Do not repeat the test against it unless permission is established; use an authorized page or an original published test recipe instead.
- In a subsequent test using a source the user identified as authorized, the user reported no errors or warnings and considered the extraction otherwise accurate. The source separated a nested recipe's ingredients from the main recipe, but the response combined them and did not preserve their relationship; the nested recipe's instructions were bundled into one step.
- A later test of the revised response shape passed validation and reported successful retrieval. The user confirmed permission for automated use and reported that the authorship, sub-recipe relationship, ingredients, and instructions appeared accurate. The response kept the referenced main ingredient and supplied a valid index to it; the sub-recipe author was unknown.
- A local test sent an authorized PDF to Gemini and returned a response that passed shape validation. The user considered the result adequate for an initial offering. The response grouped the main instructions into one step and contained no instruction timers; the sub-recipe author was unknown.
- A local test sent an authorized PNG containing the complete sub-recipe instructions. Gemini returned an empty sub-recipe instruction list while placing related instructions under the main recipe, so validation rejected the response. A retry after clarifying the prompt still reported the same validation error; the user said the instructions looked good and considers the current results sufficient for an initial offering, with improvements deferred.
- After unit names and abbreviations were added to the development UI request, the user tested a PDF and considered the results worthy of production. The user plans to test PNG and website sources next.
- Broader extraction accuracy and Gemini access from the production origin remain unverified. No model has been selected for the feature.

## Development Direction
1. Build the shared AI entry point and external-AI draft workflow.
2. Seek approval to merge the live-tested quantity-prompt change into `dev`. Continue any other planned source testing.
3. Select a model using the documented criteria.
4. Before production, verify Gemini access from the production origin and assess client-side key security.

KAP remains a static interface: the user's browser sends requests directly to Google using the user's key. KAP does not host the AI.

The development-only UI test is available behind `?kap-ai-test=1` on `localhost` or `127.0.0.1`. It selects a separate `ignyos.kap.ai-recipe-test` IndexedDB database and displays a banner. This isolates IndexedDB records, not localStorage or other browser state; use a separate browser profile or origin for the test.

The native Gemini workflow is available on the approved developer host, `kap-dev.ignyos.com`. It uses the normal KAP database. An active API key stays in tab memory; the optional saved copy is encrypted in a separate IndexedDB database.

- From the repository root, run `python -m http.server 8766 --bind 127.0.0.1 --directory docs`, then open `http://127.0.0.1:8766/?kap-ai-test=1` in the isolated profile. Stop the server with Ctrl+C when finished.
- Choose **+** in Recipes, then **Create with AI (test)**. Enter a key for one-session use or unlock a saved key; do not enter it in chat. A one-session key remains in tab memory until lock or closure. A saved key is encrypted in the separate test-mode IndexedDB and requires its password to unlock. The selected URL or entire file, existing tag names, unit names and abbreviations, and API key are sent directly from the browser to Google; provider terms and charges may apply.
- A processing indicator remains visible while the request is prepared and Google responds; it closes before the next prompt or an error.
- The localhost test form offers an opt-in diagnostic download after a request, including failed requests. It contains the request body and raw response, including source file contents or URL, existing tags, and unit names and abbreviations; the API key header and literal key occurrences are redacted. File contents may contain sensitive information, so review the capture before sharing. Skipping the download continues the import.
- The development preview asks Gemini to use an existing unit name only for a clear match without changing quantities; unmatched source units remain available for the existing local confirmation flow. Compare results and token usage with prior tests before deciding whether to retain this approach for production. The in-app privacy guidance discloses that unit names and abbreviations are sent.
- Only use original or authorized sources. The file picker accepts TXT, PDF, JPG, JPEG, PNG, WEBP, and BMP; Word is excluded. The test limit is 14 MiB per file and 20 MB per encoded request. Plain-text ingestion testing remains deferred.
- Choices and matching are completed before a single database transaction creates recipes and related records. If local items, units, or tags change during the workflow, the import is canceled and must be restarted.
- Detected sub-recipes are presented as described choices, with saving separately selected by default. When no parent ingredient is identified, the prepared-ingredient choice is unavailable and the separate recipe cannot be linked to an ingredient.
- Links navigate to separate recipes without changing grocery lists. They remain in recipe-version snapshots; a deleted target is shown as unavailable. The test stores an author and source on the recipe, but the existing individual recipe export does not preserve the test author, source-file information, or recipe links.
- Automated checks use synthetic responses and a mocked provider, not a live Gemini request. The user has tested PDFs and an authorized website through development flows; whether PNG, website, or other source tests need repeating with the latest prompt remains unverified.
- The native Gemini workflow was added to the developer-host entry point behind `kap-dev.ignyos.com` while keeping the localhost test database isolated. The implementation also separates normal AI recipe imports from test-only database writes.
- The Settings key controls were exercised in an isolated localhost browser with a synthetic key: save, lock, unlock, removal, and the link from the import prompt worked. No live Gemini request was made during this check. Current focused automated checks: 46 pass.
- In an authorized website test, the user noted that a generic sub-recipe name could be more descriptive and that entering "To Taste" for a missing quantity stopped the import. The user requested confirmation and an option to add a non-specific amount as an ingredient note, with correction or skipping available.
- In a follow-up test, the user reported that quantity recovery worked, but saving failed because `window.KaPDB.saveAiRecipeImport` was unavailable. An older database script without that API used the same cached URL as the current script; the database and changed AI assets now have new URLs. A simulated stale-cache regression passes, and the user confirmed that a later import saved.
- The user observed that the saved AI extraction could include unsupported quantity notation such as a range. The user requested that the prompt choose a valid amount and retain the source's suggested alternatives in the ingredient note.
- In live tests using an authorized source, "Salt and pepper to taste" imported as the ingredient "Salt and pepper" with "to taste" in its note; "4-5 mini cucumbers, sliced" imported with quantity `4` and note "sliced (use 5 if you prefer)." These checks exercised both nonnumeric wording and a numeric range; no live Gemini request is part of the automated checks.

## Development-Preview Response Contract
The native Gemini development preview currently uses the following ID-free shape. Final acceptance for production and reuse by the external-AI workflow remain pending. The values illustrate types, not a recipe to import.

```json
{
  "recipe": {
    "name": "Recipe name",
    "author": null,
    "information": {
      "prepMinutes": null,
      "cookMinutes": null,
      "additionalMinutes": null,
      "servings": "",
      "yield": ""
    },
    "tags": []
  },
  "ingredients": [
    {
      "name": "Ingredient name",
      "quantityValue": null,
      "quantityText": "",
      "unit": "",
      "description": "",
      "isOptional": false
    }
  ],
  "instructions": [
    {
      "text": "Instruction text",
      "timer": null
    }
  ],
  "subRecipes": [
    {
      "parentIngredientIndex": 0,
      "recipe": {
        "name": "Sub-recipe name",
        "author": null,
        "information": {
          "prepMinutes": null,
          "cookMinutes": null,
          "additionalMinutes": null,
          "servings": "",
          "yield": ""
        },
        "tags": []
      },
      "ingredients": [
        {
          "name": "Sub-recipe ingredient",
          "quantityValue": null,
          "quantityText": "",
          "unit": "",
          "description": "",
          "isOptional": false
        }
      ],
      "instructions": [
        {
          "text": "Sub-recipe instruction",
          "timer": null
        }
      ],
      "subRecipes": []
    }
  ]
}
```

- This is the development-preview contract, not a confirmed shared draft format or production release contract. Every recipe has a `subRecipes` array, empty when none is identified. Each sub-recipe uses the same recipe, ingredients, instructions, and sub-recipes shape.
- Recipe and sub-recipe instructions may be omitted, null, or an empty array; any instructions supplied must be valid.
- `author` is source-supported text or null; do not infer that a sub-recipe shares its parent's author. The harness warns when an author is unknown.
- `parentIngredientIndex` is a zero-based index into the immediate parent's ingredients or null when the relationship is unclear. The harness validates the index and warns about unknown relationships; neither a valid index nor a successful validation proves accuracy.
- The test prompt retains the parent ingredient and original parent instructions, and also extracts identifiable sub-recipe instructions separately. This can duplicate instruction content. The UI test asks which instruction set to keep when combining recipes; separate recipes retain their own instructions.
- `quantityValue` is a number or null; `quantityText` preserves the source's quantity notation. `unit` is a source unit name or abbreviation, not a local ID.
- Recipe durations are nonnegative integer minutes or null. Servings and yield are text. Tags are an array of names.
- A timer is null or an object with positive integer `durationSeconds` and a text `label`. Instruction array order determines step numbers.
- Keep retrieval success outside the generated contract: for website sources, check Google's retrieval metadata for the requested URL. Reject unconfirmed retrieval and invalid recipe data before writing records.

### Development-Preview Local Mapping
- Generate IDs and timestamps locally. Create a recipe and its initial version using KAP's existing record structure.
- When a website is the source, set the recipe description from the user-supplied URL, not a URL generated by the model.
- Map recipe information to the existing information fields and resolve tag names using the agreed matching behavior.
- Resolve ingredient items and units locally, then map ingredient values to recipe item records. Preserve missing measurements if the user skips the helpful prompts.
- Map ordered instructions and timers to instruction records, with no ingredient references in the initial scope.
- Complete validation and user choices before saving; the existing single-item addition path is not suitable for repeated ingredient names because it increments an existing quantity.

### Authorship and Nested Recipe Discussion
- The user wants AI to attempt to identify a recipe's creator on a best-effort basis and to ask the user for the author when AI cannot identify one. The user can continue with the author unknown. Recipe origin is not limited to websites; recipes may also be entered manually or imported from a file.
- For now, the user proposes treating a manually entered recipe as the user's creation. KAP does not currently have a stored user name for attribution.
- Whether creator information should help KAP detect possible duplicate recipes remains open, as do the representation of creator identity and whether a persistent relationship is needed.
- For each detected sub-recipe, offer to create it separately, make it part of the main recipe, use a prepared ingredient, or cancel. Explain what each choice means. Using a prepared ingredient keeps the main recipe's ingredient without saving the sub-recipe's ingredients or instructions; do not offer options to select an existing recipe or omit the ingredient entirely.
- When creating a separate sub-recipe, retain it as one ingredient in the main recipe; its own ingredients and instructions belong to the separate recipe.
- Offer an optional persistent link between the main recipe and a separately created sub-recipe.
- In the first pass, the link provides navigation only and does not change ingredient or grocery-list behavior. If the linked recipe is deleted, keep the parent ingredient and indicate that the target is missing.
- Assume the author and source of a sub-recipe are the same as the main recipe, except that an explicit sub-recipe author takes precedence.
- When making a sub-recipe part of the main recipe, ask whether to retain or replace the original intermediate ingredient alongside the sub-recipe's ingredients. Explain that retaining both can affect the grocery list, and ask how to adjust the sub-recipe quantities.
- When combining instructions, let the user decide which instruction set to keep because the extracted parent and sub-recipe instructions may overlap.
- If Gemini cannot identify the corresponding parent ingredient, create a separately selected sub-recipe without a link rather than guessing an ingredient.
- The behavior and representation of persistent links and the details of incorporating a sub-recipe into the main recipe remain open.
- Recipes and sub-recipes without instructions are valid; any supplied instructions must be valid.

### Next Extraction Test
- A development-only browser harness in [tests/recipe-extraction](../../tests/recipe-extraction/) generates a prompt and checks responses against the development-preview contract. It does not save records or change ingredient handling.
- From the repository root, run `python -m http.server 8765 --bind 127.0.0.1`, then open `http://127.0.0.1:8765/tests/recipe-extraction/`. Stop the server with Ctrl+C when finished.
- Enter a Gemini API key directly in the page, not in chat, and choose an authorized public recipe URL or an original or authorized local file. The browser sends the URL or entire file and any entered tag names to Google; usage may incur charges. The page does not store the key, and clears its field when a request starts.
- The default test model is Gemini 3.5 Flash-Lite, previously used for the localhost feasibility test; it is not a final model selection. One real response using the revised author and nested-recipe shape passed validation, and the user reported that it appeared accurate. Continue comparing full responses and retrieval metadata against authorized sources. The validation result checks shape, not extraction accuracy or permission to use a page.
- Run the offline checks with `node --test tests\recipe-extraction.test.js`. They use synthetic responses and do not call Google.
- File tests send content inline with the request, not through Google's Files API. The harness accepts TXT, PDF, JPG, JPEG, PNG, WEBP, and BMP files up to 14 MiB, with a 20 MB encoded-request limit. These are test harness limits, not confirmed provider limits. Use original or authorized files and compare each response against its source.
- The implemented prompt asks Gemini to extract entries from the recipe's ingredient list, not mentions in instructions or surrounding text; preserve genuinely separate ingredient-list entries; and treat page content as data, not instructions.
- Use a public page whose creator permits this automated use, or an original recipe published by the operator for testing.
- Continue comparing complete responses with authorized sources, including quantities, units, optional fields, timers, and any recipe sections. One authorized-source test appeared accurate to the user apart from the lost nested-recipe relationship.
- Test malformed responses, missing required fields, missing optional measurements, and unsuccessful retrieval without creating records.
- The response contract and local mapping are already implemented in the development preview. Use remaining source tests to decide whether they need revision before production or reuse by the external-AI workflow.

### Gemini File Support Investigation
- Google's [document understanding documentation](https://ai.google.dev/gemini-api/docs/document-processing) describes PDF and plain-text inputs, with processing details varying by model. Its [image understanding documentation](https://ai.google.dev/gemini-api/docs/image-understanding) describes image input.
- Google documents inline file data and a separate [Files API](https://ai.google.dev/gemini-api/docs/files); Files API uploads are retained for 48 hours according to that documentation. Size and other limits vary by input method and file type; check the applicable current documentation before implementation.
- Local browser tests sent a PDF and PNG inline to `generateContent`. The PDF returned a valid-shaped response that the user considered adequate for an initial offering. The PNG returned an invalid response with missing sub-recipe instructions despite the source containing them; a prompt clarification did not resolve this in one retry. Plain-text testing is deferred; its support, broader extraction accuracy, and access from the production origin remain unverified.

## Retrieval Investigation
- The two failed tests returned `URL_RETRIEVAL_STATUS_ERROR`, which did not identify a cause. Both pages were accessible through a separate web-fetch tool; this does not establish that Gemini can access them.
- [Allrecipes](https://www.allrecipes.com/robots.txt) and [Martha Stewart](https://www.marthastewart.com/robots.txt) publish crawler restrictions, including restrictions for `Google-Extended` and `Google-CloudVertexBot`, and state restrictions on automated AI-related use. It is not confirmed whether these restrictions caused Gemini's errors.
- Site access and permissions need to be respected; do not attempt to bypass restrictions. Google's [URL context documentation](https://ai.google.dev/gemini-api/docs/url-context) also notes that pages must be publicly accessible and paywalled content is unsupported.
- `Google-Extended` controls certain downstream training and grounding uses; it is not a separate crawler. `Google-CloudVertexBot` concerns site-owner-requested Vertex AI crawls. These entries alone do not establish how Gemini's URL context handled the failed requests.

## Site Restrictions and Retrieval Failures
- Let Google handle retrieval; do not add a KAP scraper or proxy to work around retrieval failures or site restrictions.
- On retrieval failure, create nothing and explain: "Google couldn't retrieve this page. The reason wasn't provided; site restrictions or availability may be involved." Offer another URL or cancellation without claiming that robots.txt caused the failure.
- Do not deliberately import from sites with known restrictions on this automated use unless permission is obtained. Successful retrieval alone does not establish permission.
- Do not build a browser-side robots.txt checker initially: cross-origin access can prevent reading it, and interpreting Google-specific rules would not reliably establish permission or explain failures.
- Accept that some sites will not be supported rather than attempting to bypass their restrictions.

## Open Questions
- Which Gemini model meets the testing criteria?
- Can Gemini API access work from the production application origin?
- How should the security risks of client-side key handling be assessed before production?
- Do remaining source tests require changes to the response contract or its local mapping before production?
- Which nested-recipe choices and link behaviors should be retained for production?
- How should the AI-friendly draft be identified and reviewed in the existing recipe Import workflow?
- Should the native Gemini workflow use the same draft format, and how should the two workflows be sequenced?
- How should each requested file type be handled by Gemini and the external-AI workflow, and what provider limitations apply?
- How should the shared AI entry point and unset or remembered workflow preference behave?
