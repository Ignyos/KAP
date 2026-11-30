const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function createEditor(selection, history) {
  const modals = [];
  const saves = [];
  const window = {
    KaPItemDiscovery: {
      buildAddItemModalOptions: (options) => options,
      validateOptionalDecimal: () => ({ ok: true, value: null })
    },
    KaPDB: {
      readItemPriceHistory: async () => history,
      saveAddedItem: async (item, values, callback) => saves.push({ item, values, callback })
    },
    KaPUI: {
      ShowDiscoveryItemModal: async (options) => {
        modals.push(options);
        return modals.length === 1 ? selection : null;
      },
      ShowAlert: async ({ message }) => { throw new Error(message); }
    }
  };
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, '..', 'docs', 'features', 'items', 'item-editor.js'), 'utf8'),
    { window }
  );
  return { window, modals, saves };
}

test('cancelling discovery does not open the editor or save an item', async () => {
  const { window, modals, saves } = createEditor(null, []);
  await window.KaPItemEditor.add({ title: 'Add', detailItems: [] });
  assert.equal(modals.length, 1);
  assert.equal(modals[0].selectionOnly, true);
  assert.equal(saves.length, 0);
});

test('existing item editor loads shared history and preserves the recipe optional control', async () => {
  const item = { id: 'egg', name: 'Eggs', categoryId: 'dairy', categoryName: 'Dairy' };
  const history = [{ id: 'revision', price: { amountCents: 250 } }];
  const { window, modals, saves } = createEditor({ item, name: item.name }, history);
  const addToRecord = () => {};
  await window.KaPItemEditor.add({
    title: 'Add Ingredient', detailItems: [], currentContextLabel: 'recipe',
    showOptionalField: true, addToRecord
  });
  assert.equal(modals[1].initialName, 'Eggs');
  assert.equal(modals[1].initialCategoryName, 'Dairy');
  assert.equal(modals[1].priceEditor.history, history);
  assert.equal(modals[1].priceEditor.price.amountCents, 250);
  assert.equal(modals[1].showOptionalField, true);
  await modals[1].onSave({ name: 'Eggs', isOptional: true, priceChanged: false });
  assert.equal(saves[0].item, item);
  assert.equal(saves[0].values.priceRevision, 'revision');
  assert.equal(saves[0].values.isOptional, true);
  assert.equal(saves[0].callback, addToRecord);
});

test('new items start without a price and cannot duplicate an existing entry', async () => {
  const { window, modals, saves } = createEditor({ item: null, name: 'Flour' }, []);
  await window.KaPItemEditor.add({
    title: 'Add', detailItems: [{ name: 'Salt' }], currentContextLabel: 'list'
  });
  assert.equal(modals[1].priceEditor.price, null);
  assert.equal(modals[1].priceEditor.history.length, 0);
  await assert.rejects(modals[1].onSave({ name: 'salt' }), /already on this list/);
  assert.equal(saves.length, 0);
  await modals[1].onSave({ name: 'Flour', priceChanged: false });
  assert.equal(saves[0].item, null);
  assert.equal(saves[0].values.priceRevision, null);
});

test('recipe additions use the supplied transaction for latest and historical snapshots', async () => {
  const records = {
    listRecords: [{ id: 'recipe', type: 'Recipe' }],
    items: [{ id: 'egg', name: 'Eggs', categoryId: 'dairy', categoryName: 'Dairy' }],
    listRecordItems: [],
    recipeInstructions: [{ id: 'step', recipeId: 'recipe', stepNumber: 1, text: 'Mix' }],
    recipeVersions: [
      { id: 'old', recipeId: 'recipe', createdDate: '2020-01-01', snapshotItems: [], snapshotInstructions: [] },
      { id: 'latest', recipeId: 'recipe', createdDate: '2021-01-01', snapshotItems: [], snapshotInstructions: [] }
    ],
    unitOfMeasures: [{ id: 'cup', isActive: true }]
  };
  const db = {
    readByKey: async (store, id) => structuredClone(records[store].find((entry) => entry.id === id)),
    readAllFromIndex: async (store, index, key) => structuredClone(records[store].filter((entry) =>
      (store === 'listRecordItems' ? entry.listRecordId : entry.recipeId) === key)),
    upsert: async (store, value) => {
      const index = records[store].findIndex((entry) => entry.id === value.id);
      if (index < 0) records[store].push(structuredClone(value));
      else records[store][index] = structuredClone(value);
    }
  };
  const window = {
    KaPDB: {},
    KaPIds: { NewId: () => 'join' },
    KaPStores: {
      STORE_NAMES: {
        LIST_RECORDS: 'listRecords', ITEMS: 'items', LIST_RECORD_ITEMS: 'listRecordItems',
        RECIPE_VERSIONS: 'recipeVersions', RECIPE_INSTRUCTIONS: 'recipeInstructions',
        UNIT_OF_MEASURES: 'unitOfMeasures'
      },
      INDEX_NAMES: {
        LIST_RECORD_ITEMS_BY_LIST_RECORD_ID: 'by_list_record_id',
        RECIPE_INSTRUCTIONS_BY_RECIPE_ID: 'by_recipe_id',
        RECIPE_VERSIONS_BY_RECIPE_ID: 'by_recipe_id'
      }
    }
  };
  const context = vm.createContext({ window });
  for (const file of ['shared/item-entry-rules.js', 'features/recipes/recipes-service.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'docs', file), 'utf8'), context);
  }
  await window.KaPRecipesService.addItemToRecipe('recipe', 'egg', 'Eggs', 0.5, '1/2', '', 'cup', true, db);
  assert.equal(records.listRecordItems[0].quantityValue, 0.5);
  assert.equal(records.recipeVersions[1].snapshotItems[0].isOptional, true);
  assert.equal(records.recipeVersions[1].snapshotItems[0].categoryName, 'Dairy');
  assert.equal(records.recipeVersions[1].snapshotInstructions[0].text, 'Mix');
  await window.KaPRecipesService.addItemToVersion('recipe', 'old', 'egg', 'Eggs', 0.75, '3/4', '', 'cup', true, db);
  assert.equal(records.recipeVersions[0].snapshotItems[0].quantityValue, 0.75);
  assert.equal(records.recipeVersions[0].snapshotItems[0].isOptional, true);
  assert.equal(records.listRecordItems.length, 1);
  await assert.rejects(
    window.KaPRecipesService.addItemToRecipe('recipe', 'egg', 'Eggs', 2, '2', '', 'cup', false, db),
    /already on this recipe/
  );
  assert.equal(records.listRecordItems[0].quantityValue, 0.5);
});
