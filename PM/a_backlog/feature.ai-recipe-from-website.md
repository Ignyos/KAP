# AI Recipe from Website

Working branch: Pending assignment
Production deployment date: Pending deployment

## Purpose
Allow users to use AI to create a recipe from a website.

## Requirements
- Add an option to the add recipe workflow to generate a recipe from a website using AI.
- Start with Google Gemini, using the provider to retrieve the website.
- The user supplies their own Gemini API key.
- Offer optional encrypted storage of the API key in IndexedDB, protected by a user-entered password.
- Keep the decrypted API key in memory for the session after unlocking, without retaining the password, and provide an explicit Lock option.
- Help users set up their API key and understand that Gemini usage is separate from the free KAP application and may incur provider charges.

## Open Questions
- Which Gemini model should be used?
- How should the user provide and manage their API key and unlock it?
- How should browser API access and the security risks of client-side key handling be assessed?
- How should Gemini retrieve the website, and what information should be sent to Google?
- How should the user review and edit the generated recipe before saving?
- How should setup guidance, errors, privacy, and provider costs be presented?
