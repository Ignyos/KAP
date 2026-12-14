const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

class Element {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.listeners = {};
    this.attributes = {};
    this.dataset = {};
    this.style = {};
    this.classList = { add() {} };
  }
  appendChild(child) { this.children.push(child); return child; }
  set innerHTML(_value) { this.children = []; }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(name, callback) { this.listeners[name] = callback; }
}

function homeHarness(aiEnabled) {
  const content = new Element('main');
  const calls = [];
  let choice = null;
  let routeHandler;
  const window = {
    KaPSettings: { KEYS: { EXPANDED_ACCORDION_SECTIONS: 'sections', MAIN_PAGE_SCROLL_TOP: 'scroll' }, get: () => null, set() {} },
    KaPListsService: { getAllLists: async () => [] },
    KaPTemplatesService: { getAllTemplates: async () => [] },
    KaPRecipesService: {
      getAllRecipes: async () => [],
      createRecipe: async () => { calls.push('new'); return { id: 'recipe' }; }
    },
    KaPListsPage: { createList: async () => { calls.push('list'); } },
    KaPTemplatesPage: { createTemplate: async () => { calls.push('pantry'); } },
    KaPRecipesPage: { importRecipeFromKap: async () => { calls.push('import'); return null; } },
    KaPDB: { isAiRecipeTest: aiEnabled },
    KaPAiRecipeTest: { start: async () => { calls.push('ai'); } },
    KaPUI: {
      ShowRecipeAddModal: async (config) => { calls.push('dialog:' + config.includeAi); return choice; },
      ShowPrompt: async () => 'Recipe'
    },
    KaPRouter: {
      onRouteChange: (callback) => { routeHandler = callback; },
      init: () => routeHandler({ view: 'home' }),
      navigate: (url) => calls.push(url)
    },
    addEventListener() {},
    requestAnimationFrame() {},
    navigator: {},
    location: { protocol: 'http:', hostname: 'localhost' }
  };
  const document = {
    createElement: (tag) => new Element(tag),
    getElementById: (id) => id === 'main-content' ? content : null,
    querySelector: () => null,
    addEventListener() {}
  };
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, '..', 'docs', 'features', 'main', 'main-page.js'), 'utf8'),
    { window, document, console }
  );
  return {
    window, calls,
    setChoice: (value) => { choice = value; },
    button: (section) => content.children[0].children.find((element) => element.dataset.sectionId === section)
      .children[0].children[1].children[0]
  };
}

test('home plus buttons preserve existing actions and route recipe choices', async () => {
  const state = homeHarness(true);
  await state.window.KaPMainPage.initialize();
  await new Promise(setImmediate);
  const click = async (section) => {
    state.button(section).listeners.click({ stopPropagation() {} });
    await new Promise(setImmediate);
  };
  assert.equal(state.button('lists').textContent, '+');
  assert.equal(state.button('templates').textContent, '+');
  assert.equal(state.button('recipes').textContent, '+');
  await click('lists');
  await click('templates');
  state.setChoice('new');
  await click('recipes');
  state.setChoice('import');
  await click('recipes');
  state.setChoice('ai');
  await click('recipes');
  state.setChoice(null);
  await click('recipes');
  assert.deepEqual(state.calls, [
    'list', 'pantry', 'dialog:true', 'new', '/recipe/recipe',
    'dialog:true', 'import', 'dialog:true', 'ai', 'dialog:true'
  ]);
});

function recipeDialogHarness() {
  const parts = Object.fromEntries(
    ['modal-card', 'modal-title', 'modal-body', 'modal-cancel-button', 'modal-confirm-button']
      .map((name) => [`.${name}`, new Element('div')])
  );
  const overlay = new Element('div');
  overlay.querySelector = (selector) => parts[selector];
  const document = {
    createElement: (tag) => new Element(tag),
    getElementById: () => ({ content: { firstElementChild: { cloneNode: () => overlay } } }),
    addEventListener() {},
    removeEventListener() {},
    body: { appendChild() {}, removeChild() {} }
  };
  const window = {};
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, '..', 'docs', 'ui', 'ui.js'), 'utf8'),
    { document, window, requestAnimationFrame() {} }
  );
  return { window, parts };
}

test('recipe choice buttons immediately return their actions', async () => {
  for (const [index, choice] of [[0, 'new'], [1, 'import'], [2, 'ai']]) {
    const state = recipeDialogHarness();
    const result = state.window.KaPUI.ShowRecipeAddModal({ includeAi: true });
    const buttons = state.parts['.modal-body'].children[0].children;
    assert.equal(buttons.length, 3);
    assert.equal(buttons[index].tag, 'button');
    assert.equal(state.parts['.modal-confirm-button'].style.display, 'none');
    buttons[index].listeners.click();
    assert.equal(await result, choice);
  }
});

test('recipe choice dialog omits AI outside test mode and cancel returns no action', async () => {
  const state = recipeDialogHarness();
  const result = state.window.KaPUI.ShowRecipeAddModal({ includeAi: false });
  assert.equal(state.parts['.modal-body'].children[0].children.length, 2);
  state.parts['.modal-cancel-button'].listeners.click();
  assert.equal(await result, null);
});
