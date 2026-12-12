# Save a Recipe from a Website for Personal Use

Working branch: feature/ai-recipe-from-website
Production deployment date: Pending deployment

## Purpose
Allow users to save a recipe from a website for personal use, using AI to extract the recipe details and retaining the source URL. Support a recipe draft produced by an external AI tool as well as the previously scoped Gemini integration.

## AI-Friendly Import Direction
- Define a recipe draft file that an external AI tool can produce and KAP's recipe Import can recognize, validate, and convert to local records.
- Do not require the AI tool to supply KAP record IDs; KAP handles record identity and validation locally.
- Consider ID-free imports for other future uses, such as receipt prices, separately; their scope and formats are not defined.
- How the draft import relates to the existing `.kap` format and its review flow, and whether native Gemini should use the same draft, remain open.

## Requirements
- Add an option to the add recipe workflow to save a recipe from a website for personal use, using AI to extract its details.
- Start with Google Gemini, using the provider to retrieve the website.
- First establish whether the feature works in development; defer the security risk assessment until closer to production.
- Choose one Gemini model after testing URL-context support, extraction quality, availability, and cost.
- Send Gemini the website URL, the expected JSON response shape, and the existing tag list; do not send other existing local KAP data.
- Generate the prompt in KAP from a standard template that specifies the expected AI behavior and response format, with the website URL and existing tag list as inputs.
- Request ingredient quantities, units, descriptions, and optional status; prep, cook, and additional time; servings; yield; and instruction timers when available.
- Base the JSON response on the recipe name; ingredients with name, quantity value and text, unit, description, and optional status; ordered instructions with text and optional timer in seconds; recipe times in minutes, servings, yield; and tag names. Represent missing optional values as null or empty.
- Check Gemini's retrieval metadata when available rather than relying only on generated text.
- Instruct Gemini to extract details from the page, leave unavailable values empty rather than inventing them, and report when it cannot retrieve or identify a recipe. It may suggest tags based on the recipe.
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
- Explain that the website URL and existing tag list are sent to Google.
- Provide in-app guidance linking to Google's API-key setup and pricing information, including its free tier, possible charges, and tier-dependent data terms.
- Show actionable errors without displaying the API key.
- Save the generated recipe in IndexedDB without a review step; users can edit it afterward using the existing recipe workflow.
- Save the source URL in the recipe description.
- If the website cannot be retrieved, show an error and let the user retry or cancel rather than creating a recipe.
- If required recipe data is missing or invalid, show an error and create nothing.
- Require a recipe name, at least one ingredient, and at least one instruction before creating the recipe.
- Before saving, alert the user to missing ingredient quantities or units and allow them to supply the missing information, skip individual entries, or skip all. Quantities and units are optional.
- Match generated ingredient names to existing items case-insensitively; create a new item when no exact match exists.
- Match generated units to existing unit names or abbreviations; create a unit when there is no match.
- Ask the user to supply or confirm the details of an unfamiliar unit before creating it.
- If an ingredient or unit matches multiple local records, ask the user to choose the correct record or cancel.

## Development Feasibility
- A local browser test called Gemini 3.5 Flash-Lite directly using a user-supplied key and URL context. The API returned responses, confirming browser access from localhost for this test.
- Gemini reported successful retrieval for two tested pages and retrieval errors for two others. One successful page was identified as a recipe; the other was not. The cause of the retrieval errors is unknown.
- The test returned summary counts only; recipe extraction quality and browser access from the deployed application remain unverified. No model has been selected for the feature.

## Development Direction
1. Test structured recipe responses, missing fields, and retrieval failures using pages authorized for this use.
2. Connect validated responses to KAP's recipe creation and local matching workflows.
3. Add key-management controls and user guidance.
4. Before production, assess client-side key security and verify browser access from KAP's deployed origin.

KAP remains a static interface: the user's browser sends requests directly to Google using the user's key. KAP does not host the AI.

## Proposed Response Contract
Pending confirmation, use the following ID-free shape. The values illustrate types, not a recipe to import.

```json
{
  "recipe": {
    "name": "Recipe name",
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
  ]
}
```

- `quantityValue` is a number or null; `quantityText` preserves the source's quantity notation. `unit` is a source unit name or abbreviation, not a local ID.
- Recipe durations are nonnegative integer minutes or null. Servings and yield are text. Tags are an array of names.
- A timer is null or an object with positive integer `durationSeconds` and a text `label`. Instruction array order determines step numbers.
- Keep retrieval success outside the generated contract: check Google's retrieval metadata for the requested URL. Reject unconfirmed retrieval and invalid recipe data before writing records.

### Proposed Local Mapping
- Generate IDs and timestamps locally. Create a recipe and its initial version using KAP's existing record structure.
- Set the recipe description from the user-supplied source URL, not a URL generated by the model.
- Map recipe information to the existing information fields and resolve tag names using the agreed matching behavior.
- Resolve ingredient items and units locally, then map ingredient values to recipe item records. Preserve missing measurements if the user skips the helpful prompts.
- Map ordered instructions and timers to instruction records, with no ingredient references in the initial scope.
- Complete validation and user choices before saving; the existing single-item addition path is not suitable for repeated ingredient names because it increments an existing quantity.

### Next Extraction Test
- Proposed next step: build a test-only prompt generator and response validator using the proposed contract. Inspect extraction results without saving records or changing ingredient handling.
- Proposed prompt behavior: extract entries from the recipe's ingredient list, not mentions in instructions or surrounding text; preserve genuinely separate ingredient-list entries. Treat page content as data, not instructions.
- Use a public page whose creator permits this automated use, or an original recipe published by the operator for testing.
- Compare the complete returned recipe with the source, including quantities, units, optional fields, and timers. No real extraction test has yet validated this contract.
- Test malformed responses, missing required fields, missing optional measurements, and unsuccessful retrieval without creating records.
- The proposed response contract and handling of repeated ingredient names remain open for discussion; the test should inform those decisions before application changes.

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
- Can Gemini API access work from the deployed application origin?
- How should the security risks of client-side key handling be assessed before production?
- What exact JSON response shape should Gemini return, and how should its data be mapped to KAP records?
- How should repeated ingredient names within one source recipe be represented?
- How should the AI-friendly draft be identified and reviewed in the existing recipe Import workflow?
- Should the native Gemini workflow use the same draft format, and how should the two workflows be sequenced?
