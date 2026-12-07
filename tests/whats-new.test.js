const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'docs', 'features', 'whats-new', 'whats-new.js'), 'utf8');
const first = { id: '20260101000000', type: 'new-feature', title: 'New', message: 'First' };
const latest = { id: '20260201000000', type: 'new-feature', title: 'New', message: 'Latest' };

function createHarness(initialState, initialNotices) {
  let state = structuredClone(initialState);
  let notices = initialNotices;
  let fetchError = null;
  let saveError = null;
  const writes = [];
  const elements = [];
  function element(tag) {
    const listeners = {};
    const classes = new Set();
    const properties = {};
    return {
      tag, listeners, children: [], attributes: {}, clientWidth: 100, scrollWidth: 100, offsetHeight: 40,
      classList: {
        add(name) { classes.add(name); },
        remove(name) { classes.delete(name); },
        toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); },
        contains(name) { return classes.has(name); }
      },
      style: {
        properties,
        setProperty(name, value) { properties[name] = value; },
        removeProperty(name) { delete properties[name]; }
      },
      setAttribute(name, value) { this.attributes[name] = value; },
      getBoundingClientRect() { return { width: this.className === 'whats-new-text' ? 200 : 100 }; },
      appendChild(child) { this.children.push(child); },
      insertAdjacentElement(_where, child) { elements.push(child); },
      addEventListener(name, callback) { listeners[name] = callback; },
      remove() { this.removed = true; }
    };
  }
  const header = element('header');
  const document = {
    body: element('body'), createElement: element, createTextNode: text => ({ textContent: text }),
    querySelector: () => header
  };
  const window = {
    addEventListener() {},
    removeEventListener() {},
    getComputedStyle: () => ({ top: '0px', columnGap: '32px' }),
    KaPStores: { STORE_NAMES: { METADATA: 'metadata' } },
    KaPDB: {
      readByKey: async () => structuredClone(state),
      upsert: async (_store, record) => {
        if (saveError) throw saveError;
        state = structuredClone(record);
        writes.push(structuredClone(record));
      }
    }
  };
  const errors = [];
  const context = {
    window, document,
    ResizeObserver: class { observe() {} disconnect() {} },
    fetch: async () => {
      if (fetchError) throw fetchError;
      return { ok: true, json: async () => notices };
    },
    console: { error: (...args) => errors.push(args) }
  };
  vm.runInNewContext(source, context);
  return {
    initialize: () => window.KaPWhatsNew.initialize(),
    get state() { return state; },
    get banner() { return elements[elements.length - 1]; },
    writes, elements, errors,
    setNotices(value) { notices = value; },
    setFetchError(value) { fetchError = value; },
    setSaveError(value) { saveError = value; }
  };
}

test('new visitors skip available notices and remain new when loading fails', async () => {
  const h = createHarness({ id: 'whats-new', isNewVisitor: true, lastDismissedId: null }, [latest, first]);
  h.setFetchError(new Error('offline'));
  await assert.rejects(h.initialize(), /offline/);
  assert.equal(h.state.isNewVisitor, true);
  h.setFetchError(null);
  await h.initialize();
  assert.equal(h.state.isNewVisitor, false);
  assert.equal(h.state.lastDismissedId, latest.id);
  assert.equal(h.elements.length, 0);
});

test('an empty first load initializes the visitor without suppressing a later notice', async () => {
  const h = createHarness({ id: 'whats-new', isNewVisitor: true, lastDismissedId: null }, []);
  await h.initialize();
  assert.equal(h.state.isNewVisitor, false);
  h.setNotices([first]);
  await h.initialize();
  assert.equal(h.banner.children[0].children[0].children[0].children[2].textContent, first.message);
});

test('returning visitors see only the latest notice and closing records its ID', async () => {
  const h = createHarness({ id: 'whats-new', isNewVisitor: false, lastDismissedId: null }, [latest, first]);
  await h.initialize();
  assert.equal(h.state.lastDismissedId, first.id);
  const [text, duplicate] = h.banner.children[0].children[0].children;
  assert.equal(text.children[0].textContent, latest.title);
  assert.equal(text.children[2].textContent, latest.message);
  assert.equal(duplicate.attributes['aria-hidden'], 'true');
  h.banner.children[2].listeners.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.state.lastDismissedId, latest.id);
  assert.equal(h.banner.removed, true);
  await h.initialize();
  assert.equal(h.elements.length, 1);
});

test('overflow loop travels one full message and gap with a screen-reader-hidden copy', async () => {
  const h = createHarness({ id: 'whats-new', isNewVisitor: false, lastDismissedId: null }, [latest]);
  await h.initialize();
  assert.equal(h.banner.classList.contains('has-overflow'), true);
  assert.equal(h.banner.style.properties['--whats-new-distance'], '232px');
  const [text, duplicate] = h.banner.children[0].children[0].children;
  assert.equal(duplicate.attributes['aria-hidden'], 'true');
  assert.equal(duplicate.children[0].textContent, text.children[0].textContent);
  assert.equal(duplicate.children[2].textContent, text.children[2].textContent);
});

test('invalid notices do not change the watermark or show a banner', async () => {
  const h = createHarness({ id: 'whats-new', isNewVisitor: false, lastDismissedId: null }, [
    { ...first, id: '20260230000000' }
  ]);
  await assert.rejects(h.initialize(), /Invalid announcement/);
  assert.equal(h.writes.length, 0);
  assert.equal(h.elements.length, 0);
});

test('duplicate notice IDs are rejected without initializing a new visitor', async () => {
  const h = createHarness({ id: 'whats-new', isNewVisitor: true, lastDismissedId: null }, [first, first]);
  await assert.rejects(h.initialize(), /Invalid announcement/);
  assert.equal(h.state.isNewVisitor, true);
  assert.equal(h.writes.length, 0);
});

test('notices require a nonempty title', async () => {
  for (const title of [undefined, '  ']) {
    const h = createHarness({ id: 'whats-new', isNewVisitor: false, lastDismissedId: null }, [{ ...first, title }]);
    await assert.rejects(h.initialize(), /Invalid announcement/);
    assert.equal(h.elements.length, 0);
  }
});

test('dismissal save failure closes the banner but leaves it pending for retry', async () => {
  const h = createHarness({ id: 'whats-new', isNewVisitor: false, lastDismissedId: null }, [first]);
  await h.initialize();
  h.setSaveError(new Error('storage failed'));
  h.banner.children[2].listeners.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.banner.removed, true);
  assert.equal(h.state.lastDismissedId, null);
  assert.match(h.errors[0][0], /Unable to save announcement dismissal/);
  h.setSaveError(null);
  await h.initialize();
  assert.equal(h.elements.length, 2);
});

test('database upgrades seed new and returning visitor states separately', () => {
  const storesSource = fs.readFileSync(path.join(__dirname, '..', 'docs', 'data', 'stores.js'), 'utf8');
  for (const [oldVersion, isNewVisitor] of [[0, true], [10, false], [11, false]]) {
    const records = {};
    const stores = {};
    const db = {
      objectStoreNames: { contains: name => !!stores[name] },
      createObjectStore(name) {
        const store = {
          indexNames: { contains: () => false },
          createIndex() {},
          getAll() { return {}; },
          put(record) { (records[name] ||= []).push(record); }
        };
        stores[name] = store;
        return store;
      }
    };
    const window = { KaPIds: { NewId: () => 'id' } };
    vm.runInNewContext(storesSource, { window });
    window.KaPStores.upgrade(db, oldVersion, { objectStore: name => stores[name] });
    assert.equal(records.metadata[0].isNewVisitor, isNewVisitor);
    assert.equal(records.metadata[0].lastDismissedId, null);
  }
});

test('service worker fetches announcements from the network rather than its cache', async () => {
  const serviceWorker = fs.readFileSync(path.join(__dirname, '..', 'docs', 'service-worker.js'), 'utf8');
  const listeners = {};
  const request = { method: 'GET', url: 'https://example.test/kap/whats-new.json', mode: 'cors' };
  let fetched = false;
  const self = {
    location: { origin: 'https://example.test', href: 'https://example.test/kap/service-worker.js' },
    addEventListener(name, callback) { listeners[name] = callback; }
  };
  vm.runInNewContext(serviceWorker, {
    self, URL,
    fetch: async value => { fetched = value === request; return 'fresh'; },
    caches: { match() { throw new Error('Announcements must not be read from cache'); } }
  });
  let response;
  listeners.fetch({ request, respondWith(promise) { response = promise; } });
  assert.equal(await response, 'fresh');
  assert.equal(fetched, true);
});
