const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('a new recipe starts with its name as an independently editable version name', async () => {
  const data = { listRecords: [], recipeVersions: [], listRecordItems: [], recipeInstructions: [] };
  let id = 0;
  const window = {
    KaPStores: {
      STORE_NAMES: {
        LIST_RECORDS: 'listRecords', RECIPE_VERSIONS: 'recipeVersions',
        LIST_RECORD_ITEMS: 'listRecordItems', RECIPE_INSTRUCTIONS: 'recipeInstructions'
      },
      INDEX_NAMES: {
        RECIPE_VERSIONS_BY_RECIPE_ID: 'by_recipe_id',
        LIST_RECORD_ITEMS_BY_LIST_RECORD_ID: 'by_list_record_id',
        RECIPE_INSTRUCTIONS_BY_RECIPE_ID: 'by_recipe_id'
      }
    },
    KaPIds: { NewId: () => 'new-' + (++id) },
    KaPDB: {
      readByKey: async (store, key) => structuredClone(data[store].find((record) => record.id === key)),
      readAllFromIndex: async (store, _index, key) => structuredClone(data[store].filter((record) => record.recipeId === key)),
      upsert: async (store, record) => {
        const index = data[store].findIndex((item) => item.id === record.id);
        if (index < 0) data[store].push(structuredClone(record));
        else data[store][index] = structuredClone(record);
      }
    }
  };
  const context = vm.createContext({ window });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'docs', 'features', 'recipes', 'recipes-service.js'), 'utf8'), context);

  const service = window.KaPRecipesService;
  const recipe = await service.createRecipe('  Garden Soup  ');
  let [version] = await service.getRecipeVersions(recipe.id);
  assert.equal(recipe.name, 'Garden Soup');
  assert.equal(version.versionName, recipe.name);

  await service.renameRecipe(recipe.id, 'New Recipe Name');
  [version] = await service.getRecipeVersions(recipe.id);
  assert.equal(version.versionName, 'Garden Soup');
  await service.updateVersionName(recipe.id, version.id, 'Family Version');
  assert.equal((await service.getRecipeVersions(recipe.id))[0].versionName, 'Family Version');

  data.listRecords.push({ id: 'legacy', type: 'Recipe', name: 'Existing Recipe' });
  const [legacyVersion] = await service.getRecipeVersions('legacy', window.KaPDB);
  assert.match(legacyVersion.versionName, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
});

test('creating a recipe version preserves navigation links and optional ingredient status', async () => {
  const stores = {
    LIST_RECORDS: 'listRecords', LIST_RECORD_ITEMS: 'listRecordItems', ITEMS: 'items',
    RECIPE_VERSIONS: 'recipeVersions', RECIPE_INSTRUCTIONS: 'recipeInstructions'
  };
  const indexes = {
    LIST_RECORD_ITEMS_BY_LIST_RECORD_ID: 'by_list_record_id',
    RECIPE_VERSIONS_BY_RECIPE_ID: 'by_recipe_id',
    RECIPE_INSTRUCTIONS_BY_RECIPE_ID: 'by_recipe_id'
  };
  const data = {
    listRecords: [{ id: 'parent', type: 'Recipe', name: 'Parent' }],
    items: [{ id: 'item', name: 'Base' }],
    listRecordItems: [{ id: 'entry', listRecordId: 'parent', itemId: 'item', name: 'Base', linkedRecipeId: 'child', isOptional: true }],
    recipeInstructions: [],
    recipeVersions: [{
      id: 'version', recipeId: 'parent', versionName: 'Original', createdDate: '2020-01-01T00:00:00.000Z',
      snapshotItems: [{ itemId: 'item', name: 'Base', linkedRecipeId: 'child', isOptional: true }],
      snapshotInstructions: []
    }]
  };
  let id = 0;
  const window = {
    KaPStores: { STORE_NAMES: stores, INDEX_NAMES: indexes },
    KaPIds: { NewId: () => 'new-' + (++id) },
    KaPDB: {
      readByKey: async (store, key) => structuredClone(data[store].find((record) => record.id === key)),
      readAllFromIndex: async (store, _index, key) => structuredClone(data[store].filter((record) =>
        (store === 'listRecordItems' ? record.listRecordId : record.recipeId) === key)),
      upsert: async (store, record) => {
        const index = data[store].findIndex((item) => item.id === record.id);
        if (index < 0) data[store].push(structuredClone(record));
        else data[store][index] = structuredClone(record);
      },
      remove: async (store, key) => {
        data[store] = data[store].filter((record) => record.id !== key);
      }
    }
  };
  const context = vm.createContext({ window });
  for (const file of ['shared/item-entry-rules.js', 'features/recipes/recipes-service.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'docs', file), 'utf8'), context);
  }
  const service = window.KaPRecipesService;
  const next = await service.createNewVersion('parent', 'Next', '', 'version');
  const current = await service.getRecipeItems('parent');
  const historical = await service.getVersionItems('parent', 'version');
  assert.equal(current[0].linkedRecipeId, 'child');
  assert.equal(current[0].isOptional, true);
  assert.equal(next.snapshotItems[0].linkedRecipeId, 'child');
  assert.equal(historical[0].linkedRecipeId, 'child');
});
