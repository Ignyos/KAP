const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const extraction = require('../docs/features/recipes/recipe-extraction.js');

const source = fs.readFileSync(path.join(__dirname, '..', 'docs', 'features', 'recipes', 'ai-recipe-test.js'), 'utf8');
const itemEntryRules = fs.readFileSync(path.join(__dirname, '..', 'docs', 'shared', 'item-entry-rules.js'), 'utf8');
const url = 'https://example.com/recipe';
const ingredient = (name, quantity = 1) => ({ name, quantityValue: quantity, quantityText: String(quantity), unit: 'cup' });
const draft = () => ({
  recipe: { name: 'Main', author: 'Creator', information: {}, tags: [] },
  ingredients: [ingredient('Base'), ingredient('Beans'), ingredient('Beans', 2)],
  instructions: [{ text: 'Main step', timer: null }],
  subRecipes: [{
    parentIngredientIndex: 0,
    recipe: { name: 'Base recipe', author: null, information: {}, tags: [] },
    ingredients: [ingredient('Water')],
    instructions: [],
    subRecipes: []
  }]
});
const sourceAnswers = { 'Gemini API key': 'test-key', 'Website URL': url };
const captureLabel = 'Offer diagnostic download (includes the source, tags, units, and response; API key header is excluded)';

function harness(recipe, answers, retrieval = 'URL_RETRIEVAL_STATUS_SUCCESS', waitForFetch = null, options = {}) {
  let nextId = 0;
  let sessionKey = '';
  const storedKey = options.storedKey || '';
  const storagePassword = options.storagePassword || 'storage-password';
  const alerts = [];
  const saved = [];
  const requests = [];
  const statuses = [];
  const dialogs = [];
  const downloads = [];
  let objectBlob;
  const names = {
    LIST_RECORDS: 'listRecords', LIST_RECORD_ITEMS: 'listRecordItems', RECIPE_VERSIONS: 'recipeVersions',
    RECIPE_INSTRUCTIONS: 'recipeInstructions', ITEMS: 'items', UNIT_OF_MEASURES: 'unitOfMeasures',
    TAGS: 'tags', RECIPE_TAG_MAP: 'recipeTagMap'
  };
  class Element {
    constructor(tag) {
      this.tag = tag;
      this.children = [];
      this.listeners = {};
      this.value = '';
      this.checked = false;
      this.files = [];
      this.textContent = '';
      this.style = {};
      this.classList = { add() {} };
      this.attributes = {};
      this.removed = false;
    }
    appendChild(child) {
      this.children.push(child);
      if (this.tag === 'select' && this.children.length === 1) this.value = child.value;
      return child;
    }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    setAttribute(name, value) { this.attributes[name] = value; }
    reportValidity() { return true; }
    focus() {}
    remove() { this.removed = true; }
    click() { downloads.push({ blob: objectBlob, name: this.download }); }
  }
  function overlay() {
    const body = new Element('body');
    const confirm = new Element('button');
    const cancel = new Element('button');
    const title = new Element('h2');
    const overlayNode = new Element('overlay');
    overlayNode.parts = { '.modal-body': body, '.modal-confirm-button': confirm, '.modal-cancel-button': cancel, '.modal-title': title };
    overlayNode.querySelector = (selector) => overlayNode.parts[selector];
    body.querySelector = () => body.children.flatMap((element) => element.children)[0] || null;
    return overlayNode;
  }
  const document = {
    createElement: (tag) => new Element(tag),
    createTextNode: (text) => {
      const node = new Element('#text');
      node.textContent = text;
      return node;
    },
    getElementById: () => ({ content: { firstElementChild: { cloneNode: overlay } } }),
    addEventListener() {},
    removeEventListener() {},
    body: {
      appendChild(node) {
        if (node.tag === 'a') return;
        if (!node.parts) {
          statuses.push(node);
          return;
        }
        dialogs.push(node);
        queueMicrotask(() => {
          const answer = answers.shift();
          if (!answer) throw new Error('Unexpected dialog: ' + node.parts['.modal-title'].textContent);
          if (answer.cancel) {
            node.parts['.modal-cancel-button'].listeners.click();
            return;
          }
          for (const label of node.parts['.modal-body'].children) {
            if (label.tag === 'fieldset') {
              const selected = answer[label.children[0].textContent];
              if (selected) {
                for (const card of label.children.slice(1)) card.children[0].checked = card.children[0].value === selected;
              }
              continue;
            }
            const control = label.children[0];
            if (!control || !Object.hasOwn(answer, label.textContent)) continue;
            if (control.type === 'checkbox') control.checked = answer[label.textContent];
            else if (control.type === 'file') control.files = [answer[label.textContent]];
            else control.value = answer[label.textContent];
            if (control.listeners.change) control.listeners.change();
          }
          node.parts['.modal-confirm-button'].listeners.click();
        });
      }
    }
  };
  const window = {
    KaPStores: { STORE_NAMES: names },
    KaPIds: { NewId: () => 'id-' + (++nextId) },
    KaPAiKeyVault: {
      hasSavedKey: async () => !!storedKey,
      isUnlocked: () => !!sessionKey,
      getSessionKey: () => {
        if (!sessionKey) throw new Error('No Gemini API key is unlocked.');
        return sessionKey;
      },
      useOneSessionKey: async (key) => { sessionKey = key; },
      unlock: async (password) => {
        if (password !== storagePassword) {
          throw new Error('Could not unlock the saved Gemini key. Check the password, or remove the saved key in Settings.');
        }
        sessionKey = storedKey;
      },
      lock: () => { sessionKey = ''; }
    },
    KaPDB: {
      isAiRecipeTest: true,
      readAll: async (name) => name === names.UNIT_OF_MEASURES
        ? (options.units || [{ id: 'cup', name: 'Cup', abbreviation: 'cup' }]) : [],
      saveAiRecipeImport: async (expected, records) => saved.push(structuredClone(records)),
      saveAiRecipeTestImport: async (expected, records) => saved.push(structuredClone(records))
    },
    KaPUI: { ShowAlert: async (alert) => alerts.push(alert) },
    KaPRouter: { navigate: () => {} },
    RecipeExtraction: extraction
  };
  const fetch = async (target, options) => {
    requests.push({ target, options });
    if (waitForFetch) await waitForFetch;
    const data = { candidates: [{
      finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(recipe) }] },
      urlContextMetadata: { urlMetadata: [{ retrievedUrl: url, urlRetrievalStatus: retrieval }] }
    }] };
    return { ok: true, status: 200, json: async () => data, text: async () => JSON.stringify(data) };
  };
  class TestURL extends URL {}
  TestURL.createObjectURL = (blob) => { objectBlob = blob; return 'blob:test'; };
  TestURL.revokeObjectURL = () => {};
  class FileReader {
    readAsDataURL(file) { this.result = 'data:application/pdf;base64,' + file.data; this.onload(); }
  }
  vm.runInNewContext(itemEntryRules, { window });
  vm.runInNewContext(source, { window, document, fetch: options.fetch || fetch, URL: TestURL, TextEncoder, Blob, FileReader, console });
  return { window, alerts, saved, requests, answers, statuses, dialogs, downloads };
}

test('opt-in PDF diagnostic captures the complete request and response without the key', async () => {
  const input = draft();
  input.subRecipes = [];
  input.recipe.name = 'Main test-key';
  const state = harness(input, [
    { ...sourceAnswers, Source: 'file', File: { name: 'recipe.pdf', size: 12, data: 'cGRmLWRhdGE=' },
      [captureLabel]: true },
    {}
  ]);
  await state.window.KaPAiRecipeTest.start();
  assert.equal(state.downloads.length, 1);
  const text = await state.downloads[0].blob.text();
  assert.doesNotMatch(text, /test-key/);
  const diagnostic = JSON.parse(text);
  assert.equal(diagnostic.request.headers['x-goog-api-key'], '[redacted]');
  assert.equal(JSON.parse(diagnostic.request.body).contents[0].parts[1].inlineData.data, 'cGRmLWRhdGE=');
  assert.match(JSON.parse(diagnostic.request.body).contents[0].parts[0].text, /Existing units: \[{"name":"Cup","abbreviation":"cup"}\]/);
  assert.equal(diagnostic.response.status, 200);
  assert.match(diagnostic.response.body, /Main \\?\[redacted\\?\]/);
  assert.equal(state.saved.length, 1);
});

test('diagnostic captures failed responses and skipping it does not suppress errors', async () => {
  const captureAnswer = { ...sourceAnswers, [captureLabel]: true };
  for (const skip of [false, true]) {
    const state = harness(draft(), [captureAnswer, skip ? { cancel: true } : {}], undefined, null, {
      fetch: async () => ({ ok: false, status: 403, text: async () => '{"error":"test-key"}' })
    });
    await state.window.KaPAiRecipeTest.start();
    assert.equal(state.alerts.length, 1);
    assert.equal(state.saved.length, 0);
    assert.equal(state.downloads.length, skip ? 0 : 1);
    if (!skip) {
      const text = await state.downloads[0].blob.text();
      assert.doesNotMatch(text, /test-key/);
      assert.equal(JSON.parse(text).response.status, 403);
    }
  }
});

test('diagnostic preserves invalid response text and records network failures', async () => {
  const captureAnswer = { ...sourceAnswers, [captureLabel]: true };
  for (const networkFailure of [false, true]) {
    const state = harness(draft(), [captureAnswer, {}], undefined, null, {
      fetch: async () => {
        if (networkFailure) throw new Error('offline test-key');
        return { ok: true, status: 200, text: async () => 'not JSON' };
      }
    });
    await state.window.KaPAiRecipeTest.start();
    const text = await state.downloads[0].blob.text();
    const response = JSON.parse(text).response;
    assert.doesNotMatch(text, /test-key/);
    assert.equal(response.status, networkFailure ? null : 200);
    assert.equal(response.body, networkFailure ? null : 'not JSON');
    if (networkFailure) assert.match(response.error, /offline \[redacted\]/);
    assert.equal(state.alerts.length, 1);
    assert.equal(state.saved.length, 0);
  }
});

test('unit matching request sends names and abbreviations only and resolves the returned name locally', async () => {
  const input = draft();
  input.subRecipes = [];
  input.ingredients = [{ ...ingredient('Oil'), unit: 'Tablespoon' }];
  const units = [{ id: 'local-unit-id', name: 'Tablespoon', abbreviation: 'tbsp', isActive: true, key: 'local-key' }];
  const state = harness(input, [sourceAnswers], undefined, null, { units });
  await state.window.KaPAiRecipeTest.start();
  const prompt = JSON.parse(state.requests[0].options.body).contents[0].parts[0].text;
  assert.match(prompt, /Existing units: \[{"name":"Tablespoon","abbreviation":"tbsp"}\]/);
  assert.doesNotMatch(prompt, /local-unit-id|local-key|isActive/);
  assert.equal(state.saved[0].listRecordItems[0].unitOfMeasureId, 'local-unit-id');
  assert.equal(state.saved[0].unitOfMeasures.length, 0);
});

test('processing status is shown until the request succeeds or fails', async () => {
  for (const shouldFail of [false, true]) {
    let finish;
    const pending = new Promise((resolve, reject) => {
      finish = () => shouldFail ? reject(new Error('offline')) : resolve();
    });
    const input = draft();
    input.subRecipes = [];
    const state = harness(input, [sourceAnswers], 'URL_RETRIEVAL_STATUS_SUCCESS', pending);
    const result = state.window.KaPAiRecipeTest.start();
    while (!state.requests.length) await new Promise((resolve) => setImmediate(resolve));
    const overlay = state.statuses[0];
    assert.equal(overlay.removed, false);
    assert.equal(overlay.children[0].attributes.role, 'status');
    assert.match(overlay.children[0].textContent, /processing.*Google/i);
    finish();
    await result;
    assert.equal(overlay.removed, true);
    assert.equal(state.saved.length, shouldFail ? 0 : 1);
    assert.equal(state.alerts.length, shouldFail ? 1 : 0);
  }
});

test('separate linked recipes retain repeated ingredients and inherit the main author', async () => {
  const state = harness(draft(), [sourceAnswers, {}, {}]);
  await state.window.KaPAiRecipeTest.start();
  assert.equal(state.saved.length, 1);
  const records = state.saved[0];
  const main = records.listRecords.find((record) => record.name === 'Main');
  const child = records.listRecords.find((record) => record.name === 'Base recipe');
  assert.equal(records.recipeVersions.find((version) => version.recipeId === main.id).versionName, main.name);
  assert.equal(records.recipeVersions.find((version) => version.recipeId === child.id).versionName, child.name);
  assert.equal(child.author, 'Creator');
  assert.deepEqual(child.source, main.source);
  const mainItems = records.listRecordItems.filter((item) => item.listRecordId === main.id);
  assert.deepEqual(mainItems.filter((item) => item.name === 'Beans').map((item) => item.quantityValue), [1, 2]);
  assert.equal(mainItems.find((item) => item.name === 'Base').linkedRecipeId, child.id);
  assert.equal(records.recipeVersions.find((version) => version.recipeId === main.id).snapshotItems[0].linkedRecipeId, child.id);
  assert.equal(state.requests[0].options.headers['x-goog-api-key'], 'test-key');
  assert.equal(state.downloads.length, 0);
  const body = state.dialogs[1].parts['.modal-body'];
  assert.match(body.children[0].textContent, /"Main" calls for "Base".*"Base recipe"/);
  const cards = body.children[1].children.slice(1);
  assert.deepEqual(cards.map((card) => card.children[0].value), ['separate', 'combine', 'prepared']);
  assert.equal(cards[0].children[0].checked, true);
});

test('choosing the prepared ingredient keeps it without saving the sub-recipe', async () => {
  const state = harness(draft(), [sourceAnswers, { 'Choose an option': 'prepared' }]);
  await state.window.KaPAiRecipeTest.start();
  assert.equal(state.saved[0].listRecords.length, 1);
  assert.ok(state.saved[0].listRecordItems.some((item) => item.name === 'Base'));
});

test('canceling a nested choice saves nothing', async () => {
  const state = harness(draft(), [sourceAnswers, { cancel: true }]);
  await state.window.KaPAiRecipeTest.start();
  assert.equal(state.saved.length, 0);
  assert.equal(state.alerts.length, 0);
});

test('combining preserves the original ingredient indexes and applies chosen quantities and instructions', async () => {
  const input = draft();
  input.ingredients[1].name = 'Second base';
  input.subRecipes.push({
    parentIngredientIndex: 1, recipe: { name: 'Second', author: 'Different', information: {}, tags: [] },
    ingredients: [ingredient('Flour')], instructions: [{ text: 'Second step', timer: null }], subRecipes: []
  });
  input.subRecipes[0].instructions = [{ text: 'Base step', timer: null }];
  const state = harness(input, [
    sourceAnswers,
    { 'Choose an option': 'combine' },
    { 'Instructions to keep (they may overlap)': 'child' },
    { 'Quantity (cup)': '3' },
    { 'Choose an option': 'separate' },
    {}
  ]);
  await state.window.KaPAiRecipeTest.start();
  assert.equal(state.saved.length, 1);
  const records = state.saved[0];
  const main = records.listRecords.find((record) => record.name === 'Main');
  const second = records.listRecords.find((record) => record.name === 'Second');
  const mainItems = records.listRecordItems.filter((item) => item.listRecordId === main.id);
  assert.deepEqual(mainItems.map((item) => item.name), ['Second base', 'Beans', 'Water']);
  assert.equal(mainItems.find((item) => item.name === 'Second base').linkedRecipeId, second.id);
  assert.equal(second.author, 'Different');
  assert.equal(records.listRecordItems.find((item) => item.name === 'Water').quantityValue, 3);
  assert.deepEqual(records.recipeInstructions.filter((step) => step.recipeId === main.id).map((step) => step.text), ['Base step']);
});

test('unconfirmed retrieval never saves records', async () => {
  const state = harness(draft(), [sourceAnswers], 'URL_RETRIEVAL_STATUS_ERROR');
  await state.window.KaPAiRecipeTest.start();
  assert.equal(state.saved.length, 0);
  assert.match(state.alerts[0].message, /confirm retrieval/);
});

test('unknown parent relationship creates an unlinked recipe and permits missing measurements', async () => {
  const input = draft();
  input.subRecipes[0].parentIngredientIndex = null;
  input.ingredients[0] = { name: 'Base' };
  input.instructions = null;
  const state = harness(input, [
    sourceAnswers,
    {},
    { 'Skip remaining missing measurements': true }
  ]);
  await state.window.KaPAiRecipeTest.start();
  assert.equal(state.saved.length, 1);
  const records = state.saved[0];
  assert.equal(records.listRecords.length, 2);
  assert.equal(records.listRecordItems.find((item) => item.name === 'Base').linkedRecipeId, '');
  assert.equal(records.listRecordItems.find((item) => item.name === 'Base').quantityValue, null);
  assert.equal(records.recipeInstructions.length, 0);
  const body = state.dialogs[1].parts['.modal-body'];
  assert.match(body.children[0].textContent, /could not identify an ingredient/);
  const cards = body.children[1].children.slice(1);
  assert.deepEqual(cards.map((card) => card.children[0].value), ['separate', 'combine']);
  assert.match(cards[0].children[1].children[1].textContent, /without an ingredient link/);
});

test('a confirmed non-specific missing quantity is added to the existing note and preserves other choices', async () => {
  const input = draft();
  input.subRecipes = [];
  input.ingredients = [{ name: 'Salt', description: 'freshly ground' }, { name: 'Pepper' }];
  const state = harness(input, [
    sourceAnswers,
    { 'Quantity (optional)': 'To Taste', 'Unit (optional)': 'cup', 'Skip remaining missing measurements': true },
    { 'How should this amount be handled?': 'note' }
  ]);
  await state.window.KaPAiRecipeTest.start();
  assert.equal(state.saved.length, 1);
  assert.equal(state.requests.length, 1);
  assert.equal(state.alerts.length, 0);
  const records = state.saved[0];
  const salt = records.listRecordItems.find((item) => item.name === 'Salt');
  const snapshot = records.recipeVersions[0].snapshotItems.find((item) => item.name === 'Salt');
  for (const item of [salt, snapshot]) {
    assert.equal(item.quantityValue, null);
    assert.equal(item.quantityText, null);
    assert.equal(item.description, 'freshly ground; To Taste');
    assert.equal(item.unitOfMeasureId, 'cup');
  }
  assert.equal(records.listRecordItems.find((item) => item.name === 'Pepper').quantityValue, null);
  assert.match(state.dialogs[2].parts['.modal-body'].children[0].textContent, /To Taste.*non-specific amount/);
  assert.equal(state.answers.length, 0);
});

test('invalid quantities can be corrected to fractions or explicitly left blank', async () => {
  for (const action of ['edit', 'blank']) {
    const input = draft();
    input.subRecipes = [];
    input.ingredients = [{ name: 'Salt', unit: 'cup', description: 'fine' }];
    const answers = [
      sourceAnswers,
      { 'Quantity (optional)': '1/0' },
      { 'How should this amount be handled?': action }
    ];
    if (action === 'edit') {
      answers.push({ Quantity: 'still invalid' }, { 'How should this amount be handled?': 'edit' }, { Quantity: '1 1/2' });
    }
    const state = harness(input, answers);
    await state.window.KaPAiRecipeTest.start();
    assert.equal(state.saved.length, 1);
    assert.equal(state.alerts.length, 0);
    const records = state.saved[0];
    for (const item of [records.listRecordItems[0], records.recipeVersions[0].snapshotItems[0]]) {
      assert.equal(item.quantityValue, action === 'edit' ? 1.5 : null);
      assert.equal(item.quantityText, action === 'edit' ? '1 1/2' : null);
      assert.equal(item.description, 'fine');
    }
    assert.equal(state.answers.length, 0);
  }
});

test('combined ingredient non-specific amounts can be noted or skipped without re-prompting for quantity', async () => {
  for (const action of ['note', 'blank']) {
    const input = draft();
    input.subRecipes[0].ingredients = [{ ...ingredient('Water', 2), unit: '', description: 'cold' }];
    const state = harness(input, [
      sourceAnswers,
      { 'Choose an option': 'combine' },
      {},
      { 'Quantity (no unit)': 'To Taste' },
      { 'How should this amount be handled?': action },
      { 'Unit (optional)': 'cup' }
    ]);
    await state.window.KaPAiRecipeTest.start();
    assert.equal(state.saved.length, 1);
    assert.equal(state.alerts.length, 0);
    const records = state.saved[0];
    const item = records.listRecordItems.find((entry) => entry.name === 'Water');
    const snapshot = records.recipeVersions[0].snapshotItems.find((entry) => entry.name === 'Water');
    for (const entry of [item, snapshot]) {
      assert.equal(entry.quantityValue, null);
      assert.equal(entry.quantityText, null);
      assert.equal(entry.description, action === 'note' ? 'cold; To Taste' : 'cold');
      assert.equal(entry.unitOfMeasureId, 'cup');
    }
    const labels = state.dialogs[5].parts['.modal-body'].children.map((element) => element.textContent);
    assert.ok(!labels.includes('Quantity (optional)'));
    assert.equal(state.answers.length, 0);
  }
});

test('canceling non-numeric quantity recovery saves nothing', async () => {
  const input = draft();
  input.subRecipes = [];
  input.ingredients = [{ name: 'Salt', unit: 'cup' }];
  const state = harness(input, [sourceAnswers, { 'Quantity (optional)': 'To Taste' }, { cancel: true }]);
  await state.window.KaPAiRecipeTest.start();
  assert.equal(state.saved.length, 0);
  assert.equal(state.alerts.length, 0);
});

test('unfamiliar units require confirmation before they are created', async () => {
  const input = draft();
  input.subRecipes = [];
  input.ingredients = [{ ...ingredient('Beans'), unit: 'scoop' }];
  const state = harness(input, [
    sourceAnswers,
    {},
    { 'Name': 'Scoop', 'Abbreviation': 'sc', 'Group': 'Other' }
  ]);
  await state.window.KaPAiRecipeTest.start();
  assert.equal(state.saved.length, 1);
  const records = state.saved[0];
  assert.equal(records.unitOfMeasures[0].name, 'Scoop');
  assert.equal(records.unitOfMeasures[0].abbreviation, 'sc');
  assert.equal(records.listRecordItems[0].unitOfMeasureId, records.unitOfMeasures[0].id);
});

test('combining another sub-recipe does not replace an already linked ingredient', async () => {
  const input = draft();
  input.subRecipes.push({
    parentIngredientIndex: 0, recipe: { name: 'Other base', author: null, information: {}, tags: [] },
    ingredients: [ingredient('Flour')], instructions: [], subRecipes: []
  });
  const state = harness(input, [
    sourceAnswers,
    {},
    {},
    { 'Choose an option': 'combine' },
    {},
    {}
  ]);
  await state.window.KaPAiRecipeTest.start();
  const records = state.saved[0];
  const main = records.listRecords.find((record) => record.name === 'Main');
  const child = records.listRecords.find((record) => record.name === 'Base recipe');
  const mainItems = records.listRecordItems.filter((item) => item.listRecordId === main.id);
  assert.equal(mainItems.find((item) => item.name === 'Base').linkedRecipeId, child.id);
  assert.ok(mainItems.some((item) => item.name === 'Flour'));
});

test('the key is reused in memory for another request but is not written to recipe records', async () => {
  const input = draft();
  input.subRecipes = [];
  const state = harness(input, [sourceAnswers, { 'Website URL': url }]);
  await state.window.KaPAiRecipeTest.start();
  await state.window.KaPAiRecipeTest.start();
  assert.equal(state.requests.length, 2);
  assert.equal(state.requests[1].options.headers['x-goog-api-key'], 'test-key');
  assert.doesNotMatch(JSON.stringify(state.saved), /test-key/);
});

test('a locked saved key is unlocked with a password instead of asking for the API key', async () => {
  const state = harness(draft(), [
    { 'How would you like to continue?': 'unlock' },
    { 'Storage password': 'storage-password' },
    { 'Website URL': url },
    {},
    {}
  ], undefined, null, { storedKey: 'saved-test-key' });
  await state.window.KaPAiRecipeTest.start();
  assert.equal(state.requests[0].options.headers['x-goog-api-key'], 'saved-test-key');
  assert.equal(state.dialogs[0].parts['.modal-title'].textContent, 'Gemini API key');
  assert.equal(state.dialogs[1].parts['.modal-title'].textContent, 'Unlock saved Gemini key');
  assert.equal(state.dialogs[2].parts['.modal-title'].textContent, 'AI recipe test');
});

test('a locked saved key can be bypassed with a one-session key without replacing the saved key', async () => {
  const state = harness(draft(), [
    { 'How would you like to continue?': 'one-session' },
    { ...sourceAnswers },
    {},
    {}
  ], undefined, null, { storedKey: 'saved-test-key' });
  await state.window.KaPAiRecipeTest.start();
  assert.equal(state.requests[0].options.headers['x-goog-api-key'], 'test-key');
  assert.equal(state.dialogs[1].parts['.modal-title'].textContent, 'AI recipe test');
});

test('failed saved-key unlock stops before sending a request and never displays a key', async () => {
  const state = harness(draft(), [
    { 'How would you like to continue?': 'unlock' },
    { 'Storage password': 'wrong-password' }
  ], undefined, null, { storedKey: 'saved-test-key' });
  await state.window.KaPAiRecipeTest.start();
  assert.equal(state.requests.length, 0);
  assert.equal(state.saved.length, 0);
  assert.equal(state.alerts.length, 1);
  assert.match(state.alerts[0].message, /Check the password/);
  assert.doesNotMatch(state.alerts[0].message, /saved-test-key|wrong-password/);
});
