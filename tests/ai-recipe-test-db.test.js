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

test('AI assets bypass older cached versions and load the current database save API', async () => {
  const docs = path.join(__dirname, '..', 'docs');
  const index = fs.readFileSync(path.join(docs, 'index.html'), 'utf8');
  const serviceWorker = fs.readFileSync(path.join(docs, 'service-worker.js'), 'utf8');
  const origin = 'http://127.0.0.1:8766';
  const files = [
    { file: 'data/db.js', legacy: ['2026-12-14-ai-import-2'] },
    { file: 'features/recipes/recipe-extraction.js', legacy: ['2026-12-23-ai-production-1', '2026-12-31-ai-import-3'] },
    { file: 'features/recipes/ai-key-vault.js', legacy: ['2026-12-31-ai-key-vault-1'] },
    { file: 'features/recipes/ai-recipe-test.js', legacy: ['2026-12-23-ai-production-1', '2026-12-31-ai-import-3', '2026-12-31-ai-key-settings-1'] },
    { file: 'features/settings/settings-page.js', legacy: ['2026-12-07-20-42', '2026-12-31-ai-key-settings-1', '2026-12-31-ai-key-settings-2'] }
  ];
  const legacyUrls = new Set(files.flatMap(({ file, legacy }) => legacy.map(version => `${origin}/${file}?v=${version}`)));
  const listeners = {};
  const self = {
    location: { origin, href: `${origin}/service-worker.js` },
    addEventListener(name, callback) { listeners[name] = callback; }
  };
  const response = text => ({ status: 200, type: 'basic', text: async () => text, clone: () => response(text) });
  let fetched = [];
  vm.runInNewContext(serviceWorker, {
    self, URL,
    caches: {
      match: async request => legacyUrls.has(request.url) ? response('stale cached asset') : undefined,
      open: async () => ({ put: async () => {} })
    },
    fetch: async request => {
      fetched.push(request.url);
      const file = files.find(entry => new URL(request.url).pathname === `/${entry.file}`);
      assert.ok(file, 'Unexpected asset request');
      return response(fs.readFileSync(path.join(docs, ...file.file.split('/')), 'utf8'));
    }
  });
  for (const { file } of files) {
    const script = index.match(new RegExp(`<script src="\\./${file.replace(/\./g, '\\.')}\\?([^"]+)"></script>`));
    assert.ok(script, `Missing versioned script: ${file}`);
    const request = { method: 'GET', url: `${origin}/${file}?${script[1]}`, mode: 'cors' };
    let result;
    listeners.fetch({ request, respondWith(promise) { result = promise; } });
    const loaded = await (await result).text();
    assert.equal(loaded, fs.readFileSync(path.join(docs, ...file.split('/')), 'utf8'));
    if (file === 'data/db.js') {
      const window = { location: { hostname: '127.0.0.1', search: '?kap-ai-test=1' } };
      vm.runInNewContext(loaded, { window, URLSearchParams });
      assert.equal(typeof window.KaPDB.saveAiRecipeImport, 'function');
    }
  }
  assert.equal(fetched.length, files.length);
});
