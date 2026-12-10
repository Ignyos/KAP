# Save a Recipe from a Website for Personal Use

Working branch: feature/ai-recipe-from-website
Production deployment date: Pending deployment

## Purpose
Allow users to save a recipe from a website for personal use, using AI to extract the recipe details and retaining the source URL.

## Requirements
- Add an option to the add recipe workflow to save a recipe from a website for personal use, using AI to extract its details.
- Start with Google Gemini, using the provider to retrieve the website.
- First establish whether the feature works in development; defer the security risk assessment until closer to production.
- Choose one Gemini model after testing URL-context support, extraction quality, availability, and cost.
- Send Gemini the website URL, the expected JSON response shape, and the existing tag list; do not send other existing local KAP data.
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
