(function () {
  var STORAGE_PREFIX = 'kap.sync.remote.';

  function normalizeSegment(value) {
    return String(value || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '_');
  }

  function buildStorageKey(context) {
    var appId = normalizeSegment(context && context.appId || 'kap');
    var environment = normalizeSegment(context && context.environment || 'prod');
    var account = normalizeSegment(context && context.accountEmail || 'anonymous');
    return STORAGE_PREFIX + appId + '.' + environment + '.' + account;
  }

  function tryParse(jsonText) {
    if (!jsonText) {
      return null;
    }

    try {
      return JSON.parse(jsonText);
    } catch (_error) {
      return null;
    }
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function newRevision() {
    if (window.KaPIds && typeof window.KaPIds.NewId === 'function') {
      return window.KaPIds.NewId();
    }

    return String(Date.now());
  }

  function readEnvelope(storageKey) {
    var stored = localStorage.getItem(storageKey);
    return tryParse(stored);
  }

  async function readPayload(context) {
    var storageKey = buildStorageKey(context);
    var envelope = readEnvelope(storageKey);
    if (!envelope || typeof envelope !== 'object') {
      return {
        found: false,
        revision: null,
        payload: null,
        updatedAt: null
      };
    }

    return {
      found: true,
      revision: envelope.revision || null,
      payload: envelope.payload ? clone(envelope.payload) : null,
      updatedAt: envelope.updatedAt || null
    };
  }

  async function writePayload(context, payload, options) {
    var writeOptions = options && typeof options === 'object' ? options : {};
    var storageKey = buildStorageKey(context);
    var current = readEnvelope(storageKey);
    var currentRevision = current && current.revision ? String(current.revision) : null;
    var expectedRevision = writeOptions.expectedRevision == null ? null : String(writeOptions.expectedRevision);

    if (expectedRevision !== currentRevision) {
      return {
        ok: false,
        conflict: true,
        revision: currentRevision,
        message: 'Remote revision changed before write completed.'
      };
    }

    var nextRevision = newRevision();
    var nowIso = new Date().toISOString();
    var nextEnvelope = {
      revision: nextRevision,
      updatedAt: nowIso,
      payload: clone(payload)
    };

    localStorage.setItem(storageKey, JSON.stringify(nextEnvelope));

    return {
      ok: true,
      conflict: false,
      revision: nextRevision,
      updatedAt: nowIso
    };
  }

  function getMode() {
    return 'mock-localstorage';
  }

  window.KaPGoogleDriveSyncRemoteAdapter = {
    getMode: getMode,
    readPayload: readPayload,
    writePayload: writePayload
  };
})();
