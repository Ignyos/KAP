const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function createService() {
  const data = {};
  const db = {
    DB_VERSION: 11,
    open: async () => {},
    readAll: async (name) => structuredClone(data[name] || []),
    readByKey: async (name, id) => structuredClone((data[name] || []).find((record) => record.id === id)),
    upsert: async (name, record) => {
      const records = data[name] || (data[name] = []);
      const index = records.findIndex((value) => value.id === record.id);
      if (index < 0) records.push(structuredClone(record));
      else records[index] = structuredClone(record);
    },
    removeHard: async (name, id) => {
      data[name] = (data[name] || []).filter((record) => record.id !== id);
    },
    replaceStores: async (stores) => {
      for (const [name, records] of Object.entries(stores)) data[name] = structuredClone(records);
    }
  };
  const window = { KaPDB: db };
  const source = fs.readFileSync(path.join(__dirname, '..', 'docs', 'features', 'settings', 'import-export-service.js'), 'utf8');
  vm.runInNewContext(source, { window });
  return { service: window.KaPImportExportService, data };
}

test('price history round-trips through replace and legacy imports start without prices', async () => {
  const { service, data } = createService();
  data.items = [{ id: 'egg', name: 'Eggs' }];
  data.itemPriceHistory = [
    { id: 'first', itemId: 'egg', changedAt: '2026-01-01T00:00:00Z', price: {
      amountCents: 445, quantity: 1, unitOfMeasureId: 'dozen', unitName: 'Dozen'
    } },
    { id: 'cleared', itemId: 'egg', changedAt: '2026-01-02T00:00:00Z', price: null }
  ];
  const backup = await service.exportData();
  const legacy = structuredClone(backup);
  legacy.exportSchemaVersion = 2;
  delete legacy.stores.itemPriceHistory;

  await service.importData(legacy, 'replace');
  assert.equal(data.itemPriceHistory.length, 0);
  await service.importData(backup, 'replace');
  assert.deepEqual(data.itemPriceHistory, backup.stores.itemPriceHistory);
});

test('merge leaves existing price history unchanged', async () => {
  const { service, data } = createService();
  data.itemPriceHistory = [{ id: 'local', itemId: 'egg', changedAt: '2026-01-01T00:00:00Z', price: null }];
  const backup = await service.exportData();
  backup.stores.itemPriceHistory.push({ id: 'imported', itemId: 'egg', changedAt: '2026-02-01T00:00:00Z', price: null });

  const result = await service.importData(backup, 'merge');
  assert.deepEqual(data.itemPriceHistory.map((record) => record.id), ['local']);
  assert.equal(result.importedStoreCounts.itemPriceHistory, 0);
  assert.equal(result.skippedPriceHistory, 2);
});

test('invalid price history cannot partially replace existing data', async () => {
  const { service, data } = createService();
  data.items = [{ id: 'egg', name: 'Eggs' }];
  const backup = await service.exportData();
  backup.stores.items = [];
  backup.stores.itemPriceHistory = [{ id: 'bad', itemId: 'egg', changedAt: 'invalid', price: null }];

  await assert.rejects(service.importData(backup, 'replace'), /invalid price history/);
  assert.equal(data.items[0].name, 'Eggs');
});
