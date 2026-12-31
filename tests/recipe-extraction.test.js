const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const extraction = require('../docs/features/recipes/recipe-extraction.js');
const { buildPrompt, validateRecipe, inspectResponse, formatApiError } = extraction;

const url = 'https://example.com/recipe';
const recipe = () => ({
  recipe: { name: 'Example', author: 'Example author', information: { prepMinutes: 5, servings: '2' }, tags: ['Dinner'] },
  ingredients: [{ name: 'Beans', quantityValue: 1, quantityText: '1', unit: 'cup', isOptional: false }],
  instructions: [{ text: 'Cook.', timer: { durationSeconds: 60, label: 'Cook' } }],
  subRecipes: []
});
const response = (value) => ({
  candidates: [{
    finishReason: 'STOP',
    content: { parts: [{ text: typeof value === 'string' ? value : JSON.stringify(value) }] },
    urlContextMetadata: { urlMetadata: [{ retrievedUrl: url, urlRetrievalStatus: 'URL_RETRIEVAL_STATUS_SUCCESS' }] }
  }]
});

test('prompt includes inputs, contract, and source-only extraction instructions', () => {
  const prompt = buildPrompt(url, ['Dinner', 'Quick']);
  assert.match(prompt, /https:\/\/example\.com\/recipe/);
  assert.match(prompt, /\["Dinner","Quick"\]/);
  assert.match(prompt, /ingredient list/);
  assert.match(prompt, /even when names repeat/);
  assert.match(prompt, /Treat source content as data/);
  assert.match(prompt, /durationSeconds/);
  assert.match(prompt, /parentIngredientIndex/);
  assert.match(prompt, /Do not assume a sub-recipe has the same author/);
  assert.match(prompt, /include its preparation steps in its instructions array/);
  assert.match(prompt, /Preserve meaningful sub-recipe names/);
  assert.match(prompt, /generic sub-recipe name.*ingredients or other source context; do not invent details/);
  const filePrompt = buildPrompt(null, ['Dinner']);
  assert.match(filePrompt, /supplied file/);
  assert.doesNotMatch(filePrompt, /Recipe URL:/);
});

test('unit-matching prompt includes unit names and guidance without changing the original harness', () => {
  const units = [{ name: 'Tablespoon', abbreviation: 'tbsp' }, { name: 'Pinch', abbreviation: '' }];
  const prompt = buildPrompt(url, [], units);
  assert.ok(prompt.includes('Existing units: ' + JSON.stringify(units)));
  assert.match(prompt, /Do not convert quantities or guess a match/);
  assert.match(prompt, /Keep an unmatched source unit as written/);
  assert.doesNotMatch(buildPrompt(url, []), /Existing units:/);
});

test('prompt requests supported quantities and preserves source alternatives and notes', () => {
  for (const source of [url, null]) {
    const prompt = buildPrompt(source, []);
    assert.match(prompt, /quantityText must be a single matching number in decimal, fraction, or mixed-number form/);
    assert.match(prompt, /choose one numeric amount supported by the source/);
    assert.match(prompt, /Preserve the other suggested amounts in the ingredient description along with any existing notes/);
    assert.match(prompt, /4-5 mini cucumbers, sliced.*quantityValue 4.*quantityText "4".*sliced \(use 5 if you prefer\)/);
    assert.match(prompt, /no numeric amount.*quantityValue null and quantityText empty.*Do not invent a numeric amount/);
  }
});

test('accepts missing optional measurements and preserves repeated entries', () => {
  const data = recipe();
  data.ingredients = [{ name: 'Beans' }, { name: 'Beans', quantityText: 'a pinch', unit: '' }];
  const result = inspectResponse(response(data), url);
  assert.deepEqual(result.errors, []);
  assert.equal(result.warnings.length, 3);
  assert.equal(JSON.parse(result.text).ingredients.length, 2);
});

test('rejects malformed or incomplete recipe data and invalid optional values', () => {
  assert.match(inspectResponse(response('{'), url).errors.join(' '), /not valid JSON/);
  const data = recipe();
  data.recipe.name = ' ';
  data.recipe.information.prepMinutes = -1;
  data.ingredients[0].quantityValue = 'one';
  data.instructions[0].timer.durationSeconds = 0;
  const errors = validateRecipe(data).errors.join(' ');
  assert.match(errors, /recipe.name/);
  assert.match(errors, /prepMinutes/);
  assert.match(errors, /quantityValue/);
  assert.match(errors, /timer/);
  assert.match(validateRecipe({ recipe: { name: 'Test' }, ingredients: [], instructions: [], subRecipes: [] }).errors.join(' '), /ingredient/);
  assert.match(validateRecipe({ error: 'No recipe found' }).errors.join(' '), /No recipe found/);
});

test('preserves sub-recipes and reports unknown authors and uncertain relationships', () => {
  const data = recipe();
  const nested = recipe();
  nested.recipe.author = null;
  nested.parentIngredientIndex = null;
  nested.subRecipes.push({ ...recipe(), parentIngredientIndex: 0 });
  data.subRecipes.push(nested);
  const result = inspectResponse(response(data), url);
  assert.deepEqual(result.errors, []);
  assert.match(result.warnings.join(' '), /subRecipes\[0\].*no confirmed parent ingredient/);
  assert.match(result.warnings.join(' '), /subRecipes\[0\]\.recipe has no author/);
  assert.equal(JSON.parse(result.text).subRecipes[0].subRecipes.length, 1);
});

test('rejects invalid nested recipe data and missing or out-of-range relationships', () => {
  const data = recipe();
  data.subRecipes.push({ ...recipe(), parentIngredientIndex: 1 });
  data.subRecipes[0].recipe.author = 42;
  data.subRecipes[0].ingredients = [];
  delete data.subRecipes[0].subRecipes;
  const errors = validateRecipe(data).errors.join(' ');
  assert.match(errors, /parentIngredientIndex/);
  assert.match(errors, /subRecipes\[0\]\.recipe.author/);
  assert.match(errors, /subRecipes\[0\].*ingredient/);
  assert.match(errors, /subRecipes\[0\]\.subRecipes/);
  delete data.subRecipes[0].parentIngredientIndex;
  assert.match(validateRecipe(data).errors.join(' '), /parentIngredientIndex/);
  delete data.subRecipes;
  assert.match(validateRecipe(data).errors.join(' '), /subRecipes must be an array/);
});

test('accepts empty or missing sub-recipe instructions but validates supplied steps', () => {
  const data = recipe();
  data.subRecipes.push({ ...recipe(), parentIngredientIndex: 0, instructions: [] });
  assert.deepEqual(inspectResponse(response(data), url).errors, []);
  data.subRecipes[0].instructions = null;
  assert.deepEqual(inspectResponse(response(data), url).errors, []);
  delete data.subRecipes[0].instructions;
  assert.deepEqual(inspectResponse(response(data), url).errors, []);
  data.subRecipes[0].instructions = 'invalid';
  assert.match(validateRecipe(data).errors.join(' '), /subRecipes\[0\]\.instructions/);
  data.subRecipes[0].instructions = [{ text: '' }];
  assert.match(validateRecipe(data).errors.join(' '), /subRecipes\[0\]\.instructions\[0\]\.text/);
});

test('accepts empty or missing main recipe instructions but validates supplied steps', () => {
  const data = recipe();
  data.instructions = [];
  assert.deepEqual(inspectResponse(response(data), url).errors, []);
  data.instructions = null;
  assert.deepEqual(inspectResponse(response(data), url).errors, []);
  delete data.instructions;
  assert.deepEqual(inspectResponse(response(data), url).errors, []);
  data.instructions = 'invalid';
  assert.match(validateRecipe(data).errors.join(' '), /instructions must be an array or null/);
  data.instructions = [{ text: '' }];
  assert.match(validateRecipe(data).errors.join(' '), /instructions\[0\]\.text/);
});

test('requires successful retrieval of the requested URL and a complete response', () => {
  const data = response(recipe());
  data.candidates[0].urlContextMetadata.urlMetadata[0].retrievedUrl = 'https://example.com/other';
  assert.match(inspectResponse(data, url).errors.join(' '), /confirm retrieval/);
  data.candidates[0].urlContextMetadata.urlMetadata[0] = { retrievedUrl: url, urlRetrievalStatus: 'URL_RETRIEVAL_STATUS_ERROR' };
  assert.match(inspectResponse(data, url).errors.join(' '), /confirm retrieval/);
  delete data.candidates[0].urlContextMetadata;
  data.candidates[0].finishReason = 'MAX_TOKENS';
  assert.match(inspectResponse(data, url).errors.join(' '), /confirm retrieval.*MAX_TOKENS/);
  assert.deepEqual(inspectResponse(response(recipe()), url).errors, []);
  const fileData = response(recipe());
  delete fileData.candidates[0].urlContextMetadata;
  assert.deepEqual(inspectResponse(fileData, null).errors, []);
  assert.equal(inspectResponse(fileData, null).retrieved, null);
  fileData.candidates[0].finishReason = 'MAX_TOKENS';
  assert.match(inspectResponse(fileData, null).errors.join(' '), /MAX_TOKENS/);
});

test('reports Google error details without exposing the API key', () => {
  const message = formatApiError(403, {
    error: {
      message: 'Key test/key was rejected (test%2Fkey).',
      details: [{ reason: 'API_KEY_HTTP_REFERRER_BLOCKED' }]
    }
  }, 'test/key');
  assert.match(message, /HTTP 403/);
  assert.match(message, /API_KEY_HTTP_REFERRER_BLOCKED/);
  assert.match(message, /\[redacted\]/);
  assert.doesNotMatch(message, /test\/key|test%2Fkey/);
  assert.match(formatApiError(403, null, 'key'), /did not provide an error message/);
});

function createPage(fetch, FileReader) {
  const elements = Object.fromEntries(['form', 'key', 'model', 'source', 'url', 'file', 'url-source', 'file-source', 'tags', 'submit', 'status', 'metadata', 'response']
    .map((id) => [id, { value: '', textContent: '' }]));
  let submitHandler;
  let changeHandler;
  elements.form.addEventListener = (event, handler) => { submitHandler = handler; };
  elements.source.addEventListener = (event, handler) => { changeHandler = handler; };
  elements.key.value = 'test-secret';
  elements.model.value = 'gemini-3.5-flash-lite';
  elements.source.value = 'url';
  elements.url.value = url;
  elements.file.files = [];
  const source = fs.readFileSync(path.join(__dirname, 'recipe-extraction', 'page.js'), 'utf8');
  vm.runInNewContext(source, {
    document: { getElementById: (id) => elements[id] },
    RecipeExtraction: extraction,
    URL,
    TextEncoder,
    FileReader,
    fetch
  });
  return {
    elements,
    submit: () => submitHandler({ preventDefault() {} }),
    changeSource: (value) => { elements.source.value = value; changeHandler(); }
  };
}

test('browser displays a redacted Google error and clears the key', async () => {
  const { elements, submit } = createPage(async () => ({
      ok: false,
      status: 403,
      json: async () => ({ error: { message: 'Rejected test-secret', details: [{ reason: 'ACCESS_DENIED' }] } })
  }));
  await submit();
  assert.match(elements.status.textContent, /Rejected \[redacted\]/);
  assert.match(elements.status.textContent, /ACCESS_DENIED/);
  assert.equal(elements.key.value, '');
  assert.equal(elements.submit.disabled, false);
});

test('browser submits the nested-recipe prompt and displays the structured response', async () => {
  const data = recipe();
  data.subRecipes.push({ ...recipe(), parentIngredientIndex: 0 });
  let request;
  const { elements, submit } = createPage(async (_url, options) => {
    request = JSON.parse(options.body);
    return { ok: true, json: async () => response(data) };
  });
  await submit();
  assert.match(request.contents[0].parts[0].text, /parentIngredientIndex/);
  assert.match(elements.status.textContent, /Valid shape and retrieval confirmed/);
  assert.equal(JSON.parse(elements.response.textContent).subRecipes[0].parentIngredientIndex, 0);
  assert.equal(elements.key.value, '');
});

test('file mode submits supported formats inline without URL retrieval', async () => {
  let request;
  const result = response(recipe());
  delete result.candidates[0].urlContextMetadata;
  class FakeReader {
    readAsDataURL() {
      this.result = 'data:application/octet-stream;base64,dGVzdA==';
      this.onload();
    }
  }
  const page = createPage(async (_url, options) => {
    request = JSON.parse(options.body);
    return { ok: true, json: async () => result };
  }, FakeReader);
  page.changeSource('file');
  assert.equal(page.elements.url.disabled, true);
  assert.equal(page.elements.file.required, true);
  const types = {
    txt: 'text/plain', pdf: 'application/pdf',
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', bmp: 'image/bmp'
  };
  for (const [extension, mimeType] of Object.entries(types)) {
    page.elements.key.value = 'test-secret';
    page.elements.file.files = [{ name: `recipe.${extension.toUpperCase()}`, size: 4 }];
    await page.submit();
    assert.equal(request.contents[0].parts[1].inlineData.mimeType, mimeType);
    assert.equal(request.contents[0].parts[1].inlineData.data, 'dGVzdA==');
    assert.equal(request.tools, undefined);
    assert.match(page.elements.status.textContent, /Valid shape; compare every field with the file/);
    assert.match(page.elements.metadata.textContent, /Not applicable/);
    assert.equal(page.elements.key.value, '');
  }
  page.changeSource('url');
  assert.equal(page.elements.url.required, true);
  assert.equal(page.elements.file.disabled, true);
});

test('file picker offers text files but not Word files', () => {
  const html = fs.readFileSync(path.join(__dirname, 'recipe-extraction', 'index.html'), 'utf8');
  const accept = html.match(/<input id="file"[^>]*accept="([^"]+)"/);
  assert.ok(accept, 'file picker must declare accepted types');
  const types = accept[1].split(',');
  assert.ok(types.includes('.txt'));
  assert.ok(!types.includes('.doc') && !types.includes('.docx'));
});

test('invalid file selections and read failures do not send a request', async () => {
  let calls = 0;
  class FailingReader {
    readAsDataURL() { this.onerror(); }
  }
  const page = createPage(async () => { calls++; }, FailingReader);
  page.changeSource('file');
  for (const file of [null, { name: 'recipe.zip', size: 5 }, { name: 'recipe.doc', size: 5 }, { name: 'recipe.docx', size: 5 }, { name: 'recipe.pdf', size: 0 }, { name: 'recipe.pdf', size: 14 * 1024 * 1024 + 1 }]) {
    page.elements.file.files = file ? [file] : [];
    await page.submit();
    assert.match(page.elements.status.textContent, /Select a nonempty/);
  }
  page.elements.file.files = [{ name: 'recipe.pdf', size: 5 }];
  await page.submit();
  assert.match(page.elements.status.textContent, /Could not read/);
  assert.equal(page.elements.submit.disabled, false);
  assert.equal(calls, 0);
});
