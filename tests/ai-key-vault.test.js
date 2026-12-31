const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

const source = fs.readFileSync(path.join(__dirname, '..', 'docs', 'features', 'recipes', 'ai-key-vault.js'), 'utf8');

function createVault(isAiRecipeTest = false) {
  const databases = new Map();
  const listeners = {};
  const indexedDB = {
    open(name) {
      const request = {};
      queueMicrotask(() => {
        let database = databases.get(name);
        const isNew = !database;
        if (!database) {
          const stores = new Map();
          database = {
            objectStoreNames: { contains: (storeName) => stores.has(storeName) },
            createObjectStore(storeName) {
              const records = new Map();
              stores.set(storeName, records);
              return { records };
            },
            transaction(storeName) {
              const records = stores.get(storeName);
              const transaction = {};
              transaction.objectStore = () => ({
                get(key) {
                  const result = {};
                  queueMicrotask(() => {
                    result.result = records.get(key);
                    if (result.onsuccess) result.onsuccess();
                    if (transaction.oncomplete) transaction.oncomplete();
                  });
                  return result;
                },
                put(value) {
                  const result = {};
                  records.set(value.id, value);
                  queueMicrotask(() => {
                    if (result.onsuccess) result.onsuccess();
                    if (transaction.oncomplete) transaction.oncomplete();
                  });
                  return result;
                },
                delete(key) {
                  const result = {};
                  records.delete(key);
                  queueMicrotask(() => {
                    if (result.onsuccess) result.onsuccess();
                    if (transaction.oncomplete) transaction.oncomplete();
                  });
                  return result;
                }
              });
              transaction.abort = () => {};
              return transaction;
            },
            close() {}
          };
          databases.set(name, database);
        }
        request.result = database;
        if (isNew && request.onupgradeneeded) request.onupgradeneeded({ target: { result: database } });
        if (request.onsuccess) request.onsuccess();
      });
      return request;
    }
  };
  const window = {
    KaPDB: { isAiRecipeTest },
    indexedDB,
    crypto: webcrypto,
    TextEncoder,
    TextDecoder,
    addEventListener(name, listener) { listeners[name] = listener; }
  };
  vm.runInNewContext(source, { window, Uint8Array, Promise, Error });
  return { vault: window.KaPAiKeyVault, listeners, databases };
}

test('saved Gemini keys are encrypted, unlocked only with the password, and locked explicitly', async () => {
  const { vault, databases } = createVault();
  await vault.saveEncryptedKey('gemini-secret', 'a-long-storage-password');

  assert.equal(await vault.hasSavedKey(), true);
  assert.equal(vault.isUnlocked(), true);
  assert.equal(vault.getSessionKey(), 'gemini-secret');

  const stored = [...databases.values()][0];
  const envelope = stored.transaction('encryptedKeys').objectStore().get('gemini-api-key');
  await new Promise((resolve) => { envelope.onsuccess = resolve; });
  assert.doesNotMatch(JSON.stringify(envelope.result), /gemini-secret|a-long-storage-password/);

  vault.lock();
  assert.equal(vault.isUnlocked(), false);
  assert.throws(() => vault.getSessionKey(), /No Gemini API key is unlocked/);
  await vault.unlock('a-long-storage-password');
  assert.equal(vault.getSessionKey(), 'gemini-secret');
});

test('wrong passwords cannot unlock the key and return a recovery action', async () => {
  const { vault } = createVault();
  await vault.saveEncryptedKey('gemini-secret', 'correct-password');
  vault.lock();

  await assert.rejects(vault.unlock('wrong-password'), /Check the password.*remove the saved key/);
  assert.equal(vault.isUnlocked(), false);
});

test('removing the saved key also locks the current session key', async () => {
  const { vault } = createVault();
  await vault.saveEncryptedKey('gemini-secret', 'storage-password');
  await vault.removeSavedKey();

  assert.equal(await vault.hasSavedKey(), false);
  assert.equal(vault.isUnlocked(), false);
});

test('one-session keys are memory-only and pagehide clears the unlocked key', async () => {
  const { vault, listeners } = createVault();
  await vault.useOneSessionKey('one-session-secret');

  assert.equal(await vault.hasSavedKey(), false);
  assert.equal(vault.getSessionKey(), 'one-session-secret');
  assert.equal(vault.isSavedKeyUnlocked(), false);
  listeners.pagehide();
  assert.equal(vault.isUnlocked(), false);
});

test('a one-session key does not unlock an existing saved key', async () => {
  const { vault } = createVault();
  await vault.saveEncryptedKey('saved-secret', 'storage-password');
  vault.lock();
  await vault.useOneSessionKey('temporary-secret');

  assert.equal(await vault.hasSavedKey(), true);
  assert.equal(vault.isUnlocked(), true);
  assert.equal(vault.isSavedKeyUnlocked(), false);
  assert.equal(vault.getSessionKey(), 'temporary-secret');
});

test('empty keys and storage passwords are rejected', async () => {
  const { vault } = createVault();
  await assert.rejects(vault.useOneSessionKey('  '), /Enter a Gemini API key/);
  await assert.rejects(vault.saveEncryptedKey('gemini-secret', ''), /Enter a password/);
});

test('local AI recipe tests use a separate encrypted-key database', async () => {
  const { vault, databases } = createVault(true);
  assert.equal(await vault.hasSavedKey(), false);
  assert.equal(databases.has('ignyos.kap.ai-key-vault-test'), true);
  assert.equal(databases.has('ignyos.kap.ai-key-vault'), false);
});
