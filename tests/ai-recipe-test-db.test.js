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
  return window.KaPDB.open().then(() => ({ openedName, isTest: window.KaPDB.isAiRecipeTest }));
}

test('AI test mode opens a separate database only on a local host', async () => {
  for (const host of ['localhost', '127.0.0.1']) {
    assert.deepEqual(await openDatabase(host, '?kap-ai-test=1'), {
      openedName: 'ignyos.kap.ai-recipe-test', isTest: true
    });
  }
  for (const [host, query] of [
    ['localhost', ''],
    ['localhost', '?kap-ai-test=0'],
    ['kap-dev.ignyos.com', '?kap-ai-test=1'],
    ['example.com', '?kap-ai-test=1']
  ]) {
    assert.deepEqual(await openDatabase(host, query), { openedName: 'ignyos.kap', isTest: false });
  }
});
