const form = document.getElementById('form');
const keyInput = document.getElementById('key');
const modelInput = document.getElementById('model');
const urlInput = document.getElementById('url');
const tagsInput = document.getElementById('tags');
const submit = document.getElementById('submit');
const status = document.getElementById('status');
const metadata = document.getElementById('metadata');
const output = document.getElementById('response');

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const key = keyInput.value.trim();
  const model = modelInput.value.trim();
  const url = urlInput.value.trim();
  const tags = tagsInput.value.split(/\r?\n/).map((tag) => tag.trim()).filter(Boolean);
  metadata.textContent = '';
  output.textContent = '';
  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch {
    status.textContent = 'Enter a valid public HTTP or HTTPS URL.';
    return;
  }
  if (!key || !/^[a-zA-Z0-9._-]+$/.test(model) || !['http:', 'https:'].includes(parsedUrl.protocol) || parsedUrl.username || parsedUrl.password) {
    status.textContent = 'Enter a key, a valid model ID, and a public HTTP or HTTPS URL without credentials.';
    return;
  }

  keyInput.value = '';
  submit.disabled = true;
  status.textContent = 'Waiting for Google...';
  const redact = (text) => text.split(key).join('[redacted]');
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ parts: [{ text: RecipeExtraction.buildPrompt(url, tags) }] }],
        tools: [{ url_context: {} }]
      })
    });
    if (!response.ok) {
      let errorBody;
      try {
        errorBody = await response.json();
      } catch {
        errorBody = null;
      }
      status.textContent = RecipeExtraction.formatApiError(response.status, errorBody, key);
      return;
    }
    let data;
    try {
      data = await response.json();
    } catch {
      status.textContent = 'Google returned an invalid JSON API response.';
      return;
    }
    const result = RecipeExtraction.inspectResponse(data, url);
    status.textContent = redact([
      result.errors.length ? 'INVALID / UNCONFIRMED' : 'Valid shape and retrieval confirmed; compare every field with the source.',
      ...result.errors.map((error) => `Error: ${error}`),
      ...result.warnings.map((warning) => `Warning: ${warning}`)
    ].join('\n'));
    metadata.textContent = redact(JSON.stringify({ attempts: result.attempts, usage: result.usage }, null, 2));
    output.textContent = redact(result.text || '(No model text returned.)');
  } catch {
    status.textContent = 'Request failed. Check your network connection and browser access to the Gemini API before retrying.';
  } finally {
    submit.disabled = false;
  }
});
