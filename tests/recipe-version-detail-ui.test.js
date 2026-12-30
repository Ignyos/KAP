const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

class Element {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.attributes = {};
    this.listeners = {};
    this.textContent = '';
  }
  appendChild(child) { this.children.push(child); return child; }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  get options() { return this.children; }
  focus() {}
  setSelectionRange() {}
}

function find(element, predicate) {
  if (predicate(element)) return element;
  for (const child of element.children) {
    const result = find(child, predicate);
    if (result) return result;
  }
  return null;
}

function harness(collapsed = false) {
  const calls = [];
  const data = new Map([['kap.recipeDetailsCollapsed', JSON.stringify({ collapsed })]]);
  const localStorage = {
    getItem: (key) => data.get(key) || null,
    setItem: (key, value) => data.set(key, value)
  };
  const window = {
    KaPDB: { isAiRecipeTest: false },
    KaPRouter: { navigate: (url) => calls.push(['navigate', url]) },
    KaPUI: {
      BuildBatchSizeStepper: () => ({ node: new Element('div') }),
      ShowAlert: async ({ message }) => calls.push(['error', message]),
      ShowRecipeCloneModal: async () => ({ name: 'Recipe copy' }),
      ShowConfirm: async () => true
    },
    KaPRecipesService: {
      updateVersionName: async (...args) => calls.push(['name', ...args]),
      updateVersionNote: async (...args) => calls.push(['note', ...args]),
      cloneRecipe: async (...args) => { calls.push(['clone', ...args]); return { id: 'clone' }; },
      deleteRecipeVersion: async (...args) => calls.push(['delete', ...args]),
      getRecipeVersions: async () => [{ id: 'other' }]
    }
  };
  const context = vm.createContext({
    window, localStorage, document: { createElement: (tag) => new Element(tag) },
    requestAnimationFrame: (callback) => callback()
  });
  const file = path.join(__dirname, '..', 'docs', 'features', 'recipes', 'recipes-page.js');
  const source = fs.readFileSync(file, 'utf8').replace(
    '  window.KaPRecipesPage = {',
    `  window.renderVersionDetailsForTest = appendRecipeDetailsTabbedSection;
       window.renderBatchSizeForTest = appendBatchSizeSection;
       appendDescriptionTabContent = function () {};
       appendInformationTabContent = function () {};
       appendTagsTabContent = function () {};
       renderDetailInto = async function (container, record, hooks, versionId) {
         window.onTestRender(versionId);
       };
  window.KaPRecipesPage = {`
  );
  window.onTestRender = (id) => calls.push(['render', id]);
  vm.runInContext(source, context);

  const shell = new Element('div');
  const container = { querySelector: (selector) => selector === '.detail-shell' ? shell : null };
  const record = { id: 'recipe', name: 'Recipe', information: { servings: '4' } };
  const version = { id: 'version', versionName: 'Original', versionNote: 'Initial note' };
  const hooks = {};
  return {
    window, shell, container, record, version, hooks, calls,
    render: () => window.renderVersionDetailsForTest(container, record, hooks, [version], version, version, [])
  };
}

test('expanded details restore version editing and keep the selector name in sync', async () => {
  const state = harness();
  await state.render();
  const nameLabel = find(state.shell, (e) => e.tag === 'label' && e.children[0]?.textContent === 'Version name');
  const noteLabel = find(state.shell, (e) => e.tag === 'label' && e.children[0]?.textContent === 'Version notes (optional)');
  const name = nameLabel && find(nameLabel, (e) => e.tag === 'input');
  const note = noteLabel && find(noteLabel, (e) => e.tag === 'textarea');
  const select = find(state.shell, (e) => e.attributes['aria-label'] === 'Select recipe version');
  assert.ok(name && note && select);
  assert.equal(find(state.shell, (e) => e.className === 'recipe-detail-summary'), null);
  assert.equal(find(state.shell, (e) => e.textContent === 'No additional details'), null);
  assert.equal(note.value, 'Initial note');

  name.value = ' Updated ';
  await name.listeners.change();
  assert.deepEqual(state.calls[0], ['name', 'recipe', 'version', 'Updated']);
  assert.equal(select.options[0].textContent, 'Updated');
  assert.equal(name.value, 'Updated');

  note.value = ' Revised note ';
  await note.listeners.change();
  assert.deepEqual(state.calls[1], ['note', 'recipe', 'version', 'Revised note']);

  state.window.KaPRecipesService.updateVersionName = async () => { throw new Error('Cannot rename'); };
  name.value = 'Rejected';
  await name.listeners.change();
  assert.equal(name.value, 'Updated');
  assert.equal(select.options[0].textContent, 'Updated');
  assert.deepEqual(state.calls[2], ['error', 'Cannot rename']);

  state.window.KaPRecipesService.updateVersionNote = async () => { throw new Error('Cannot save note'); };
  note.value = 'Rejected note';
  await note.listeners.change();
  assert.equal(note.value, 'Revised note');
  assert.deepEqual(state.calls[3], ['error', 'Cannot save note']);
});

test('batch size uses a section heading and the hint styling hook', () => {
  const state = harness();
  state.window.renderBatchSizeForTest(state.container, state.record, state.hooks, state.version.id, 1);
  const heading = find(state.shell, (e) => e.textContent === 'Batch Size');
  const hint = find(state.shell, (e) => e.className === 'recipe-batch-size-hint');
  assert.equal(heading.tag, 'h3');
  assert.equal(hint.tag, 'p');
});

test('expanded details retain existing recipe author and source without a summary', async () => {
  const state = harness();
  state.record.author = 'Recipe author';
  state.record.source = { type: 'file', value: 'recipe.pdf' };
  await state.render();
  assert.ok(find(state.shell, (e) => e.textContent === 'Author: Recipe author'));
  assert.ok(find(state.shell, (e) => e.textContent === 'Source: recipe.pdf'));
  assert.equal(find(state.shell, (e) => e.className === 'recipe-detail-summary'), null);
});

test('AI test details avoid duplicating author and file source already shown elsewhere', async () => {
  const state = harness();
  state.window.KaPDB.isAiRecipeTest = true;
  state.record.author = 'Recipe author';
  state.record.source = { type: 'file', value: 'recipe.pdf' };
  await state.render();
  assert.equal(find(state.shell, (e) => e.textContent === 'Author: Recipe author'), null);
  assert.equal(find(state.shell, (e) => e.textContent === 'Source: recipe.pdf'), null);

  const urlState = harness();
  urlState.window.KaPDB.isAiRecipeTest = true;
  urlState.record.source = { type: 'url', value: 'https://example.test/recipe' };
  await urlState.render();
  assert.ok(find(urlState.shell, (e) => e.textContent === 'Source: https://example.test/recipe'));
});

test('clone and delete act on the selected version', async () => {
  const state = harness();
  await state.render();
  const clone = find(state.shell, (e) => e.textContent === 'Clone Version');
  const remove = find(state.shell, (e) => e.textContent === 'Delete Version');
  assert.ok(clone && remove);
  await clone.listeners.click();
  await remove.listeners.click();
  assert.deepEqual(state.calls, [
    ['clone', 'recipe', 'version', 'Recipe copy'], ['navigate', '/recipe/clone'],
    ['delete', 'recipe', 'version'], ['render', 'other']
  ]);
});

test('cancelled clone and delete do not change recipes', async () => {
  const state = harness();
  state.window.KaPUI.ShowRecipeCloneModal = async () => null;
  state.window.KaPUI.ShowConfirm = async () => false;
  await state.render();
  await find(state.shell, (e) => e.textContent === 'Clone Version').listeners.click();
  await find(state.shell, (e) => e.textContent === 'Delete Version').listeners.click();
  assert.deepEqual(state.calls, []);
});

test('collapsed details hide version controls while retaining the selector', async () => {
  const state = harness(true);
  await state.render();
  assert.equal(find(state.shell, (e) => e.textContent === 'Serves 4'), null);
  assert.equal(find(state.shell, (e) => e.className === 'recipe-version-name-input'), null);
  const select = find(state.shell, (e) => e.attributes['aria-label'] === 'Select recipe version');
  assert.ok(select);
  select.value = 'other';
  await select.listeners.change();
  assert.deepEqual(state.calls, [['render', 'other']]);
});
