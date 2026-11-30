const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function createServices() {
  const data = {
    listRecords: [{ id: 'pantry', type: 'Template' }, { id: 'grocery', type: 'List' }],
    items: [{ id: 'egg', name: 'Eggs' }],
    unitOfMeasures: [{ id: 'dozen', name: 'Dozen', abbreviation: 'doz' }],
    listRecordItems: [{
      id: 'entry', listRecordId: 'pantry', itemId: 'egg', name: 'Eggs',
      quantity: 0.5, quantityValue: 0.5, quantityText: '1/2', unitOfMeasureId: 'dozen'
    }]
  };
  const window = {
    KaPStores: {
      STORE_NAMES: { LIST_RECORDS: 'listRecords', LIST_RECORD_ITEMS: 'listRecordItems', ITEMS: 'items', UNIT_OF_MEASURES: 'unitOfMeasures' },
      INDEX_NAMES: { LIST_RECORDS_BY_TYPE: 'by_type', LIST_RECORD_ITEMS_BY_LIST_RECORD_ID: 'by_list_record_id' }
    },
    KaPIds: { NewId: () => 'new-entry' },
    KaPDB: {
      readAll: async (name) => structuredClone(data[name] || []),
      readByKey: async (name, id) => structuredClone((data[name] || []).find((record) => record.id === id)),
      readAllFromIndex: async (name, index, key) => structuredClone((data[name] || []).filter((record) =>
        index === 'by_type' ? record.type === key : record.listRecordId === key)),
      upsert: async (name, record) => {
        const records = data[name] || (data[name] = []);
        const index = records.findIndex((value) => value.id === record.id);
        if (index < 0) records.push(structuredClone(record));
        else records[index] = structuredClone(record);
      }
    }
  };
  const context = vm.createContext({ window });
  for (const file of ['shared/item-entry-rules.js', 'features/templates/templates-service.js', 'features/lists/lists-service.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'docs', file), 'utf8'), context);
  }
  return { window, data };
}

test('pantry quantity controls preserve fractions and unit display', async () => {
  const { window } = createServices();
  const service = window.KaPTemplatesService;
  assert.equal((await service.getTemplateItems('pantry'))[0].uomAbbreviation, 'doz');
  assert.equal((await service.incrementTemplateItemQuantity('pantry', 'entry')).quantity, 1.5);
  assert.equal((await service.decrementTemplateItemQuantity('pantry', 'entry')).quantity, 0.5);
});

test('adding a pantry item to a grocery list preserves its fractional quantity and unit', async () => {
  const { window } = createServices();
  const detail = (await window.KaPTemplatesService.getTemplateItems('pantry'))[0];
  await window.KaPListsService.addItemToList('grocery', detail.itemId, detail.name, detail.quantityValue,
    detail.description, detail.unitOfMeasureId, detail.quantityText);
  const result = (await window.KaPListsService.getListItems('grocery'))[0];
  assert.equal(result.quantityValue, 0.5);
  assert.equal(result.quantityText, '1/2');
  assert.equal(result.uomAbbreviation, 'doz');
});
