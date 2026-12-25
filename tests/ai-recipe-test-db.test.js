const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'docs', 'data', 'db.js'), 'utf8');

function openDatabase(hostname, search) {
  let openedName;
  const window = { location: { hostname, search } };
  const indexedDB = {
    open(name) {
      openedName = name;
      const request = {};
      queueMicrotask(() => {
        request.result = {};
        request.onsuccess();
      });
      return request;
    }
  };
  vm.runInNewContext(source, { window, indexedDB, URLSearchParams });
  return window.KaPDB.open().then(() => ({ openedName, isTest: window.KaPDB.isAiRecipeTest, db: window.KaPDB }));
}

test('AI test mode opens a separate database only on a local host', async () => {
  for (const host of ['localhost', '127.0.0.1']) {
    const result = await openDatabase(host, '?kap-ai-test=1');
    assert.equal(result.openedName, 'ignyos.kap.ai-recipe-test');
    assert.equal(result.isTest, true);
  }
  for (const [host, query] of [
    ['localhost', ''],
    ['localhost', '?kap-ai-test=0'],
    ['kap-dev.ignyos.com', '?kap-ai-test=1'],
    ['example.com', '?kap-ai-test=1']
  ]) {
    const result = await openDatabase(host, query);
    assert.equal(result.openedName, 'ignyos.kap');
    assert.equal(result.isTest, false);
    await assert.rejects(result.db.saveAiRecipeTestImport({}, {}), /only available in the local test database/);
  }
});
