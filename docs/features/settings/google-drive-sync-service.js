(function () {
  var ACCOUNT_KEY = window.KaPSettings.KEYS.SYNC_ACCOUNT_LINK;
  var STATUS_KEY = window.KaPSettings.KEYS.SYNC_STATUS;
  var CONFLICT_MODE_KEY = window.KaPSettings.KEYS.SYNC_CONFLICT_MODE;
  var AUTO_SYNC_DEBOUNCE_MS = 2500;

  var state = {
    autoSyncInitialized: false,
    autoSyncTimer: null,
    syncInFlight: null,
    googleAuth: {
      accessToken: null,
      expiresAtMs: 0,
      scope: '',
      tokenType: ''
    }
  };

  var CONFLICT_MODES = {
    ASK_USER: 'askUser',
    PREFER_LOCAL: 'preferLocal',
    PREFER_CLOUD: 'preferCloud'
  };

  var REMOTE_MODES = {
    MOCK: 'mock',
    GOOGLE_DRIVE: 'googleDrive'
  };
  var SYNC_MANIFEST_RECORD_ID = 'sync-manifest';

  function getStoreName(key, fallback) {
    if (!window.KaPStores || !window.KaPStores.STORE_NAMES) {
      return fallback;
    }

    return window.KaPStores.STORE_NAMES[key] || fallback;
  }

  function getSyncTombstoneStoreName() {
    return getStoreName('SYNC_TOMBSTONES', 'syncTombstones');
  }

  function getSyncManifestStoreName() {
    return getStoreName('SYNC_STORE_MANIFEST', 'syncStoreManifest');
  }

  function getCoreStoreNames() {
    var storeNamesMap = window.KaPStores && window.KaPStores.STORE_NAMES ? window.KaPStores.STORE_NAMES : {};
    var allNames = Object.keys(storeNamesMap).map(function (key) {
      return storeNamesMap[key];
    });
    var excluded = {};
    excluded[getSyncTombstoneStoreName()] = true;
    excluded[getSyncManifestStoreName()] = true;

    return allNames.filter(function (storeName) {
      return !excluded[storeName];
    });
  }

  function getRemoteAdapter() {
    var remoteMode = getRemoteMode();
    var selectedAdapter = null;
    if (remoteMode === REMOTE_MODES.GOOGLE_DRIVE) {
      selectedAdapter = window.KaPGoogleDriveSyncGoogleAdapter || null;
    } else {
      selectedAdapter = window.KaPGoogleDriveSyncRemoteAdapter || null;
    }

    if (!selectedAdapter) {
      return null;
    }

    if (typeof selectedAdapter.readPayload !== 'function') {
      return null;
    }

    if (typeof selectedAdapter.writePayload !== 'function') {
      return null;
    }

    return selectedAdapter;
  }

  function getGoogleConfig() {
    var fromAppSettings = window.KaPAppSettings && window.KaPAppSettings.googleDriveSync
      ? window.KaPAppSettings.googleDriveSync
      : {};
    var fromRuntime = window.KaPGoogleDriveSyncGoogleConfig || {};

    return Object.assign({}, fromAppSettings, fromRuntime);
  }

  function getGoogleClientId() {
    var config = getGoogleConfig();
    var candidate = config.clientId || '';
    return String(candidate).trim();
  }

  function getGoogleScopes() {
    var config = getGoogleConfig();
    var configured = Array.isArray(config.scopes) ? config.scopes : null;
    var defaults = [
      'https://www.googleapis.com/auth/drive.file',
      'openid',
      'email',
      'profile'
    ];
    var scopes = configured && configured.length ? configured : defaults;
    return scopes.join(' ');
  }

  function ensureGoogleIdentitySdk() {
    if (window.google && window.google.accounts && window.google.accounts.oauth2) {
      return;
    }

    throw new Error('Google Identity SDK is not loaded. Add https://accounts.google.com/gsi/client to the page.');
  }

  function setGoogleAuthToken(tokenResponse) {
    var expiresIn = Number(tokenResponse && tokenResponse.expires_in || 0);
    var now = Date.now();
    state.googleAuth = {
      accessToken: String(tokenResponse && tokenResponse.access_token || ''),
      expiresAtMs: expiresIn > 0 ? now + (expiresIn * 1000) : 0,
      scope: String(tokenResponse && tokenResponse.scope || ''),
      tokenType: String(tokenResponse && tokenResponse.token_type || '')
    };
  }

  function clearGoogleAuthToken() {
    state.googleAuth = {
      accessToken: null,
      expiresAtMs: 0,
      scope: '',
      tokenType: ''
    };
  }

  function hasValidGoogleAccessToken() {
    if (!state.googleAuth.accessToken) {
      return false;
    }

    if (!state.googleAuth.expiresAtMs) {
      return true;
    }

    return Date.now() < (state.googleAuth.expiresAtMs - 30000);
  }

  async function requestGoogleAccessToken(promptMode) {
    ensureGoogleIdentitySdk();

    var clientId = getGoogleClientId();
    if (!clientId) {
      var settingsLoadError = window.KaPAppSettingsLoadError ? String(window.KaPAppSettingsLoadError) : '';
      if (settingsLoadError) {
        throw new Error('Google OAuth clientId is not configured. appsettings load failed: ' + settingsLoadError);
      }

      throw new Error('Google OAuth clientId is not configured. Set docs/appsettings.json googleDriveSync.clientId.');
    }

    var scope = getGoogleScopes();

    return new Promise(function (resolve, reject) {
      var tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: scope,
        callback: function (response) {
          if (response && response.error) {
            reject(new Error(String(response.error_description || response.error || 'Google authentication failed.')));
            return;
          }

          if (!response || !response.access_token) {
            reject(new Error('Google authentication did not return an access token.'));
            return;
          }

          resolve(response);
        }
      });

      tokenClient.requestAccessToken({
        prompt: promptMode || 'consent'
      });
    });
  }

  async function ensureGoogleAccessToken() {
    if (hasValidGoogleAccessToken()) {
      return state.googleAuth.accessToken;
    }

    var tokenResponse = await requestGoogleAccessToken('consent');
    setGoogleAuthToken(tokenResponse);
    return state.googleAuth.accessToken;
  }

  async function fetchGoogleUserProfile(accessToken) {
    var response = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      method: 'GET',
      headers: {
        Authorization: 'Bearer ' + accessToken
      }
    });

    if (!response.ok) {
      throw new Error('Unable to fetch Google user profile.');
    }

    return response.json();
  }

  async function linkGoogleAccount() {
    var accessToken = await ensureGoogleAccessToken();
    var profile = await fetchGoogleUserProfile(accessToken);
    var email = String(profile && profile.email || '').trim();
    if (!email) {
      throw new Error('Google profile did not include an email address.');
    }

    var linkedAccount = {
      provider: 'google',
      email: email,
      subject: profile && profile.sub ? String(profile.sub) : null,
      name: profile && profile.name ? String(profile.name) : null,
      picture: profile && profile.picture ? String(profile.picture) : null,
      linkedAt: new Date().toISOString()
    };

    window.KaPSettings.set(ACCOUNT_KEY, linkedAccount);
    setStatus({
      lastStatus: 'linked',
      lastMessage: 'Google account linked. Automatic sync is enabled while online.'
    });

    initializeAutoSync();
    scheduleAutoSync('account-linked');
    return linkedAccount;
  }

  function getRemoteMode() {
    var mode = String(window.KaPSettings.get(window.KaPSettings.KEYS.SYNC_REMOTE_MODE) || REMOTE_MODES.MOCK);
    if (mode !== REMOTE_MODES.MOCK && mode !== REMOTE_MODES.GOOGLE_DRIVE) {
      return REMOTE_MODES.MOCK;
    }

    return mode;
  }

  function setRemoteMode(mode) {
    var nextMode = String(mode || '');
    if (nextMode !== REMOTE_MODES.MOCK && nextMode !== REMOTE_MODES.GOOGLE_DRIVE) {
      throw new Error('Invalid remote sync mode.');
    }

    window.KaPSettings.set(window.KaPSettings.KEYS.SYNC_REMOTE_MODE, nextMode);
    scheduleAutoSync('remote-mode-change');
    return nextMode;
  }

  function getRuntimeEnvironment() {
    return (window.location && window.location.hostname === 'kap-dev.ignyos.com') ? 'dev' : 'prod';
  }

  function buildRemoteContext(account) {
    var accessToken = hasValidGoogleAccessToken() ? state.googleAuth.accessToken : null;
    return {
      appId: 'kap',
      environment: getRuntimeEnvironment(),
      accountEmail: account && account.email ? String(account.email) : '',
      accessToken: accessToken
    };
  }

  function safeIso(value) {
    if (!value) {
      return null;
    }

    var normalized = new Date(value);
    if (Number.isNaN(normalized.getTime())) {
      return null;
    }

    return normalized.toISOString();
  }

  function findLatestUpdate(records) {
    var maxIso = null;
    for (var i = 0; i < records.length; i++) {
      var record = records[i] || {};
      var candidate = safeIso(record.updatedDate || record.updatedAt || null);
      if (!candidate) {
        continue;
      }
      if (!maxIso || candidate > maxIso) {
        maxIso = candidate;
      }
    }

    return maxIso;
  }

  function canonicalize(value) {
    if (Array.isArray(value)) {
      return value.map(canonicalize);
    }

    if (!value || typeof value !== 'object') {
      return value;
    }

    var result = {};
    Object.keys(value).sort().forEach(function (key) {
      result[key] = canonicalize(value[key]);
    });
    return result;
  }

  function stableStringify(value) {
    return JSON.stringify(canonicalize(value));
  }

  function deepClone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function simpleHash(input) {
    var hash = 2166136261;
    for (var i = 0; i < input.length; i++) {
      hash ^= input.charCodeAt(i);
      hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
    }

    return (hash >>> 0).toString(16).padStart(8, '0');
  }

  async function getManifestRecords() {
    if (!window.KaPDB || typeof window.KaPDB.readAll !== 'function') {
      return [];
    }

    var manifestStoreName = getSyncManifestStoreName();
    if (typeof window.KaPDB.readByKey !== 'function') {
      return [];
    }

    var record = await window.KaPDB.readByKey(manifestStoreName, SYNC_MANIFEST_RECORD_ID);
    var syncMap = record && record.sync && typeof record.sync === 'object' ? record.sync : {};
    return Object.keys(syncMap).sort().map(function (storeName) {
      var entry = syncMap[storeName] || {};
      return {
        store: storeName,
        localLastUpdate: entry.localLastUpdate || null,
        cloudLastSeenUpdate: entry.cloudLastSeenUpdate || null,
        lastSyncedAt: entry.lastSyncedAt || null,
        cloudRevision: entry.cloudRevision || null,
        dirty: entry.dirty === true,
        lastSyncStatus: entry.lastSyncStatus || 'idle',
        lastError: entry.lastError || null
      };
    });
  }

  async function updateManifestMap(mutator) {
    if (!window.KaPDB || typeof window.KaPDB.readByKey !== 'function' || typeof window.KaPDB.upsert !== 'function') {
      return;
    }

    var manifestStoreName = getSyncManifestStoreName();
    var currentRecord = await window.KaPDB.readByKey(manifestStoreName, SYNC_MANIFEST_RECORD_ID);
    var currentMap = currentRecord && currentRecord.sync && typeof currentRecord.sync === 'object'
      ? currentRecord.sync
      : {};
    var nextMap = mutator(Object.assign({}, currentMap)) || {};

    await window.KaPDB.upsert(manifestStoreName, {
      id: SYNC_MANIFEST_RECORD_ID,
      sync: nextMap
    });
  }

  async function buildLocalPayloadScaffold(options) {
    var includeRecords = !(options && options.includeRecords === false);
    var nowIso = new Date().toISOString();
    var coreStoreNames = getCoreStoreNames();
    var tombstones = await window.KaPDB.readAll(getSyncTombstoneStoreName());
    var tombstonesByStore = {};
    (tombstones || []).forEach(function (entry) {
      var storeName = String(entry && entry.storeName || '');
      if (!storeName) {
        return;
      }
      tombstonesByStore[storeName] = (tombstonesByStore[storeName] || 0) + 1;
    });

    var storesMeta = {};
    var stores = {};

    for (var i = 0; i < coreStoreNames.length; i++) {
      var storeName = coreStoreNames[i];
      var records = await window.KaPDB.readAll(storeName);
      var sortedRecords = (records || []).slice().sort(function (a, b) {
        return String(a && a.id || '').localeCompare(String(b && b.id || ''));
      });
      var latestUpdate = findLatestUpdate(sortedRecords);
      var contentHash = simpleHash(stableStringify(sortedRecords));

      storesMeta[storeName] = {
        lastUpdate: latestUpdate,
        recordCount: sortedRecords.length,
        tombstoneCount: Number(tombstonesByStore[storeName] || 0),
        contentHash: contentHash
      };

      if (includeRecords) {
        stores[storeName] = sortedRecords;
      }
    }

    return {
      schemaVersion: 1,
      appId: 'kap',
      environment: getRuntimeEnvironment(),
      generatedAt: nowIso,
      checkpoint: {
        cloudRevision: null,
        syncRunId: window.KaPIds && typeof window.KaPIds.NewId === 'function' ? window.KaPIds.NewId() : String(Date.now()),
        syncedAt: null
      },
      storesMeta: storesMeta,
      stores: includeRecords ? stores : {},
      tombstones: (tombstones || []).slice()
    };
  }

  function toManifestMap(records) {
    var map = {};
    (records || []).forEach(function (entry) {
      if (!entry || !entry.store) {
        return;
      }

      map[String(entry.store)] = entry;
    });
    return map;
  }

  function compareIso(a, b) {
    if (!a && !b) {
      return 0;
    }
    if (a && !b) {
      return 1;
    }
    if (!a && b) {
      return -1;
    }
    if (a === b) {
      return 0;
    }
    return a > b ? 1 : -1;
  }

  function buildEmptyPayloadSkeleton() {
    return {
      schemaVersion: 1,
      appId: 'kap',
      environment: getRuntimeEnvironment(),
      generatedAt: new Date().toISOString(),
      checkpoint: {
        cloudRevision: null,
        syncRunId: window.KaPIds && typeof window.KaPIds.NewId === 'function' ? window.KaPIds.NewId() : String(Date.now()),
        syncedAt: null
      },
      storesMeta: {},
      stores: {},
      tombstones: []
    };
  }

  async function applyPulledStores(pulledStoreRecordsMap) {
    var storeNames = Object.keys(pulledStoreRecordsMap || {});
    if (!storeNames.length) {
      return;
    }

    await window.KaPDB.replaceStores(pulledStoreRecordsMap, { skipSyncTracking: true });
  }

  async function buildSyncPlan(remotePayload, localPayloadSummary, localManifestMap) {
    var plan = {
      pushStores: [],
      pullStores: [],
      noopStores: []
    };
    var remoteStoresMeta = remotePayload && remotePayload.storesMeta && typeof remotePayload.storesMeta === 'object'
      ? remotePayload.storesMeta
      : {};
    var storeNames = getCoreStoreNames();

    for (var i = 0; i < storeNames.length; i++) {
      var storeName = storeNames[i];
      var localManifestEntry = localManifestMap[storeName] || {};
      var localSummaryEntry = localPayloadSummary.storesMeta && localPayloadSummary.storesMeta[storeName]
        ? localPayloadSummary.storesMeta[storeName]
        : {};
      var remoteEntry = remoteStoresMeta[storeName] || {};

      var localTs = localManifestEntry.localLastUpdate || localSummaryEntry.lastUpdate || null;
      var remoteTs = remoteEntry.lastUpdate || null;
      var freshness = compareIso(localTs, remoteTs);

      if (freshness > 0) {
        plan.pushStores.push(storeName);
      } else if (freshness < 0) {
        plan.pullStores.push(storeName);
      } else {
        plan.noopStores.push(storeName);
      }
    }

    return plan;
  }

  async function markManifestAfterPlannedSync(plan, syncedAtIso, cloudRevision, localPayloadSummary, remotePayload) {
    var remoteStoresMeta = remotePayload && remotePayload.storesMeta && typeof remotePayload.storesMeta === 'object'
      ? remotePayload.storesMeta
      : {};

    await updateManifestMap(function (syncMap) {
      var pushSet = {};
      var pullSet = {};
      (plan.pushStores || []).forEach(function (storeName) { pushSet[storeName] = true; });
      (plan.pullStores || []).forEach(function (storeName) { pullSet[storeName] = true; });

      var allStores = Object.keys(syncMap || {});
      allStores.forEach(function (storeName) {
        var existing = syncMap[storeName] || {};
        var localSummary = localPayloadSummary.storesMeta && localPayloadSummary.storesMeta[storeName]
          ? localPayloadSummary.storesMeta[storeName]
          : {};
        var remoteSummary = remoteStoresMeta[storeName] || {};
        var isTouched = pushSet[storeName] || pullSet[storeName];

        if (!isTouched) {
          return;
        }

        var lastUpdate = pushSet[storeName]
          ? (localSummary.lastUpdate || existing.localLastUpdate || null)
          : (remoteSummary.lastUpdate || existing.localLastUpdate || null);

        syncMap[storeName] = {
          localLastUpdate: lastUpdate,
          cloudLastSeenUpdate: remoteSummary.lastUpdate || lastUpdate,
          lastSyncedAt: syncedAtIso,
          cloudRevision: cloudRevision || null,
          dirty: false,
          lastSyncStatus: 'completed',
          lastError: null
        };
      });

      return syncMap;
    });
  }

  async function markManifestAfterSync(cloudRevision, syncedAtIso) {
    await updateManifestMap(function (syncMap) {
      Object.keys(syncMap).forEach(function (storeName) {
        var existing = syncMap[storeName] || {};
        syncMap[storeName] = {
          localLastUpdate: existing.localLastUpdate || null,
          cloudLastSeenUpdate: existing.localLastUpdate || existing.cloudLastSeenUpdate || null,
          lastSyncedAt: syncedAtIso,
          cloudRevision: cloudRevision || null,
          dirty: false,
          lastSyncStatus: 'completed',
          lastError: null
        };
      });
      return syncMap;
    });
  }

  async function markManifestConflict(message) {
    await updateManifestMap(function (syncMap) {
      Object.keys(syncMap).forEach(function (storeName) {
        var existing = syncMap[storeName] || {};
        syncMap[storeName] = {
          localLastUpdate: existing.localLastUpdate || null,
          cloudLastSeenUpdate: existing.cloudLastSeenUpdate || null,
          lastSyncedAt: existing.lastSyncedAt || null,
          cloudRevision: existing.cloudRevision || null,
          dirty: true,
          lastSyncStatus: 'conflict',
          lastError: message || 'Remote write conflict'
        };
      });
      return syncMap;
    });
  }

  async function markManifestError(message) {
    await updateManifestMap(function (syncMap) {
      Object.keys(syncMap).forEach(function (storeName) {
        var existing = syncMap[storeName] || {};
        syncMap[storeName] = {
          localLastUpdate: existing.localLastUpdate || null,
          cloudLastSeenUpdate: existing.cloudLastSeenUpdate || null,
          lastSyncedAt: existing.lastSyncedAt || null,
          cloudRevision: existing.cloudRevision || null,
          dirty: existing.dirty === true,
          lastSyncStatus: 'error',
          lastError: message || 'Sync error'
        };
      });
      return syncMap;
    });
  }

  async function getSyncDebugSnapshot() {
    var manifest = await getManifestRecords();
    var payload = await buildLocalPayloadScaffold({ includeRecords: false });
    var account = getAccountLink();
    var remoteAdapter = getRemoteAdapter();
    var remoteState = null;
    if (account && remoteAdapter) {
      remoteState = await remoteAdapter.readPayload(buildRemoteContext(account));
    }
    var dirtyCount = manifest.filter(function (entry) { return entry && entry.dirty === true; }).length;

    return {
      manifest: manifest,
      dirtyCount: dirtyCount,
      selectedRemoteMode: getRemoteMode(),
      adapterMode: remoteAdapter && typeof remoteAdapter.getMode === 'function' ? remoteAdapter.getMode() : 'not-configured',
      remoteRevision: remoteState && remoteState.revision ? remoteState.revision : null,
      payloadSummary: {
        schemaVersion: payload.schemaVersion,
        appId: payload.appId,
        environment: payload.environment,
        generatedAt: payload.generatedAt,
        storeCount: Object.keys(payload.storesMeta || {}).length,
        tombstoneCount: Array.isArray(payload.tombstones) ? payload.tombstones.length : 0
      }
    };
  }

  function getAccountLink() {
    var account = window.KaPSettings.get(ACCOUNT_KEY);
    if (!account || typeof account !== 'object') {
      return null;
    }

    var email = String(account.email || '').trim();
    if (!email) {
      return null;
    }

    return {
      provider: 'google',
      email: email,
      linkedAt: account.linkedAt || null
    };
  }

  function getStatus() {
    var status = window.KaPSettings.get(STATUS_KEY);
    if (!status || typeof status !== 'object') {
      return {
        pendingLocalChanges: false,
        lastSyncAt: null,
        lastStatus: 'idle',
        lastMessage: 'Not synced yet.'
      };
    }

    return {
      pendingLocalChanges: status.pendingLocalChanges === true,
      lastSyncAt: status.lastSyncAt || null,
      lastStatus: status.lastStatus || 'idle',
      lastMessage: status.lastMessage || 'Not synced yet.'
    };
  }

  function setStatus(patch) {
    var current = getStatus();
    var next = {
      pendingLocalChanges: patch && patch.pendingLocalChanges != null ? patch.pendingLocalChanges : current.pendingLocalChanges,
      lastSyncAt: patch && patch.lastSyncAt != null ? patch.lastSyncAt : current.lastSyncAt,
      lastStatus: patch && patch.lastStatus ? patch.lastStatus : current.lastStatus,
      lastMessage: patch && patch.lastMessage ? patch.lastMessage : current.lastMessage
    };

    window.KaPSettings.set(STATUS_KEY, next);
    return next;
  }

  function getConflictMode() {
    var mode = String(window.KaPSettings.get(CONFLICT_MODE_KEY) || CONFLICT_MODES.ASK_USER);
    if (mode !== CONFLICT_MODES.ASK_USER && mode !== CONFLICT_MODES.PREFER_LOCAL && mode !== CONFLICT_MODES.PREFER_CLOUD) {
      return CONFLICT_MODES.ASK_USER;
    }
    return mode;
  }

  function setConflictMode(mode) {
    var nextMode = String(mode || '');
    if (nextMode !== CONFLICT_MODES.ASK_USER && nextMode !== CONFLICT_MODES.PREFER_LOCAL && nextMode !== CONFLICT_MODES.PREFER_CLOUD) {
      throw new Error('Invalid conflict mode.');
    }

    window.KaPSettings.set(CONFLICT_MODE_KEY, nextMode);
    return nextMode;
  }

  async function linkAccount(email) {
    if (getRemoteMode() === REMOTE_MODES.GOOGLE_DRIVE) {
      return linkGoogleAccount();
    }

    var normalizedEmail = String(email || '').trim();
    if (!normalizedEmail) {
      throw new Error('Email is required.');
    }

    var linkedAccount = {
      provider: 'google',
      email: normalizedEmail,
      linkedAt: new Date().toISOString()
    };

    window.KaPSettings.set(ACCOUNT_KEY, linkedAccount);
    setStatus({
      lastStatus: 'linked',
      lastMessage: 'Google account linked. Automatic sync is enabled while online.'
    });

    initializeAutoSync();
    scheduleAutoSync('account-linked');

    return linkedAccount;
  }

  function signOut() {
    clearScheduledAutoSync();
    var hasGoogleToken = !!state.googleAuth.accessToken;
    if (hasGoogleToken && window.google && window.google.accounts && window.google.accounts.oauth2 && typeof window.google.accounts.oauth2.revoke === 'function') {
      try {
        window.google.accounts.oauth2.revoke(state.googleAuth.accessToken, function () {});
      } catch (_revokeError) {
        // Ignore revoke failures during sign-out.
      }
    }
    clearGoogleAuthToken();
    window.KaPSettings.set(ACCOUNT_KEY, null);
    setStatus({
      pendingLocalChanges: false,
      lastStatus: 'signedOut',
      lastMessage: 'Cloud link disconnected. Local data remains on this device.'
    });
  }

  function hasLinkedAccount() {
    return !!getAccountLink();
  }

  function clearScheduledAutoSync() {
    if (state.autoSyncTimer) {
      clearTimeout(state.autoSyncTimer);
      state.autoSyncTimer = null;
    }
  }

  function scheduleAutoSync(reason) {
    if (!hasLinkedAccount()) {
      return false;
    }

    clearScheduledAutoSync();
    state.autoSyncTimer = setTimeout(function () {
      state.autoSyncTimer = null;
      syncNow({
        trigger: 'auto',
        reason: reason || 'scheduled',
        silent: true
      });
    }, AUTO_SYNC_DEBOUNCE_MS);

    return true;
  }

  function initializeAutoSync() {
    if (state.autoSyncInitialized) {
      return;
    }

    state.autoSyncInitialized = true;

    window.addEventListener('online', function () {
      scheduleAutoSync('online');
    });

    window.addEventListener('focus', function () {
      scheduleAutoSync('focus');
    });

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') {
        scheduleAutoSync('visible');
      }
    });

    scheduleAutoSync('startup');
  }

  function markPendingLocalChanges() {
    setStatus({
      pendingLocalChanges: true,
      lastStatus: 'pending',
      lastMessage: 'Local changes are pending sync.'
    });

    scheduleAutoSync('local-change');
  }

  async function syncNow(options) {
    var runOptions = options && typeof options === 'object' ? options : {};
    if (state.syncInFlight) {
      return state.syncInFlight;
    }

    state.syncInFlight = (async function () {
      var account = getAccountLink();
      if (!account) {
        return {
          ok: false,
          message: 'Link a Google account before syncing.'
        };
      }

      var remoteAdapter = getRemoteAdapter();
      if (!remoteAdapter) {
        setStatus({
          lastStatus: 'error',
          lastMessage: 'Sync adapter is not configured for mode: ' + getRemoteMode() + '.'
        });
        await markManifestError('Sync adapter is not configured for mode: ' + getRemoteMode() + '.');
        return {
          ok: false,
          message: 'Sync adapter is not configured for mode: ' + getRemoteMode() + '.'
        };
      }

      if (getRemoteMode() === REMOTE_MODES.GOOGLE_DRIVE && !hasValidGoogleAccessToken()) {
        try {
          await ensureGoogleAccessToken();
        } catch (tokenError) {
          var tokenErrorMessage = tokenError && tokenError.message ? tokenError.message : 'Google authentication is required before syncing.';
          await markManifestError(tokenErrorMessage);
          setStatus({
            pendingLocalChanges: true,
            lastStatus: 'error',
            lastMessage: tokenErrorMessage
          });
          return {
            ok: false,
            message: tokenErrorMessage
          };
        }
      }

      setStatus({
        lastStatus: 'syncing',
        lastMessage: runOptions.trigger === 'auto'
          ? 'Syncing changes automatically...'
          : 'Syncing changes...'
      });

      if (navigator && navigator.onLine === false) {
        setStatus({
          lastStatus: 'offline',
          lastMessage: 'Sync unavailable while offline. Local edits were kept unchanged.'
        });
        return {
          ok: false,
          message: 'Sync unavailable while offline. Local edits were kept unchanged.'
        };
      }

      var context = buildRemoteContext(account);
      var remoteBefore = await remoteAdapter.readPayload(context);
      if (remoteBefore && remoteBefore.unavailable === true) {
        var unavailableMessage = remoteBefore.message || 'Selected remote adapter is unavailable.';
        await markManifestError(unavailableMessage);
        setStatus({
          pendingLocalChanges: true,
          lastStatus: 'error',
          lastMessage: unavailableMessage
        });
        return {
          ok: false,
          message: unavailableMessage
        };
      }
      var remotePayload = remoteBefore && remoteBefore.payload ? remoteBefore.payload : null;
      var localPayloadSummary = await buildLocalPayloadScaffold({ includeRecords: false });
      var localManifestRecords = await getManifestRecords();
      var localManifestMap = toManifestMap(localManifestRecords);
      var plan = await buildSyncPlan(remotePayload, localPayloadSummary, localManifestMap);

      var pulledStoreRecordsMap = {};
      if (plan.pullStores.length > 0 && remotePayload && remotePayload.stores) {
        for (var i = 0; i < plan.pullStores.length; i++) {
          var pullStoreName = plan.pullStores[i];
          var remoteStoreRecords = Array.isArray(remotePayload.stores[pullStoreName])
            ? deepClone(remotePayload.stores[pullStoreName])
            : [];
          pulledStoreRecordsMap[pullStoreName] = remoteStoreRecords;
        }
      }

      if (Object.keys(pulledStoreRecordsMap).length > 0) {
        await applyPulledStores(pulledStoreRecordsMap);
      }

      var didRemoteWrite = false;
      var writeResult = null;
      if (plan.pushStores.length > 0 || !remotePayload) {
        var outgoingPayload = remotePayload ? deepClone(remotePayload) : buildEmptyPayloadSkeleton();
        outgoingPayload.generatedAt = new Date().toISOString();
        outgoingPayload.checkpoint = outgoingPayload.checkpoint && typeof outgoingPayload.checkpoint === 'object'
          ? outgoingPayload.checkpoint
          : {};
        outgoingPayload.checkpoint.cloudRevision = remoteBefore && remoteBefore.revision ? remoteBefore.revision : null;
        outgoingPayload.checkpoint.syncRunId = window.KaPIds && typeof window.KaPIds.NewId === 'function'
          ? window.KaPIds.NewId()
          : String(Date.now());

        outgoingPayload.storesMeta = outgoingPayload.storesMeta && typeof outgoingPayload.storesMeta === 'object'
          ? outgoingPayload.storesMeta
          : {};
        outgoingPayload.stores = outgoingPayload.stores && typeof outgoingPayload.stores === 'object'
          ? outgoingPayload.stores
          : {};

        for (var j = 0; j < plan.pushStores.length; j++) {
          var pushStoreName = plan.pushStores[j];
          var localStoreRecords = await window.KaPDB.readAll(pushStoreName);
          var sortedLocalRecords = (localStoreRecords || []).slice().sort(function (a, b) {
            return String(a && a.id || '').localeCompare(String(b && b.id || ''));
          });
          var localStoreSummary = localPayloadSummary.storesMeta && localPayloadSummary.storesMeta[pushStoreName]
            ? localPayloadSummary.storesMeta[pushStoreName]
            : {
              lastUpdate: findLatestUpdate(sortedLocalRecords),
              recordCount: sortedLocalRecords.length,
              tombstoneCount: 0,
              contentHash: simpleHash(stableStringify(sortedLocalRecords))
            };

          outgoingPayload.stores[pushStoreName] = sortedLocalRecords;
          outgoingPayload.storesMeta[pushStoreName] = localStoreSummary;
        }

        writeResult = await remoteAdapter.writePayload(context, outgoingPayload, {
          expectedRevision: remoteBefore && remoteBefore.revision ? remoteBefore.revision : null
        });

        if (!writeResult || writeResult.ok !== true) {
          if (writeResult && writeResult.unavailable === true) {
            var unavailableWriteMessage = writeResult.message || 'Selected remote adapter is unavailable.';
            await markManifestError(unavailableWriteMessage);
            setStatus({
              pendingLocalChanges: true,
              lastStatus: 'error',
              lastMessage: unavailableWriteMessage
            });

            return {
              ok: false,
              message: unavailableWriteMessage
            };
          }

          var conflictMessage = writeResult && writeResult.message
            ? writeResult.message
            : 'Unable to sync because remote data changed. Try again.';

          await markManifestConflict(conflictMessage);
          setStatus({
            pendingLocalChanges: true,
            lastStatus: 'conflict',
            lastMessage: conflictMessage
          });

          return {
            ok: false,
            message: conflictMessage
          };
        }

        didRemoteWrite = true;
        remotePayload = outgoingPayload;
      }

      var syncedAtIso = didRemoteWrite && writeResult && writeResult.updatedAt
        ? writeResult.updatedAt
        : new Date().toISOString();
      var finalCloudRevision = didRemoteWrite && writeResult && writeResult.revision
        ? writeResult.revision
        : (remoteBefore && remoteBefore.revision ? remoteBefore.revision : null);
      await markManifestAfterPlannedSync(plan, syncedAtIso, finalCloudRevision, localPayloadSummary, remotePayload);

      setStatus({
        pendingLocalChanges: false,
        lastSyncAt: syncedAtIso,
        lastStatus: 'completed',
        lastMessage: runOptions.trigger === 'auto'
          ? 'Automatic sync completed.'
          : 'Sync completed.'
      });

      return {
        ok: true,
        message: runOptions.trigger === 'auto'
          ? 'Automatic sync completed.'
          : 'Sync completed.'
      };
    })();

    try {
      return await state.syncInFlight;
    } finally {
      state.syncInFlight = null;
    }
  }

  window.KaPGoogleDriveSyncService = {
    CONFLICT_MODES: CONFLICT_MODES,
    getAccountLink: getAccountLink,
    getStatus: getStatus,
    getConflictMode: getConflictMode,
    setConflictMode: setConflictMode,
    REMOTE_MODES: REMOTE_MODES,
    getRemoteMode: getRemoteMode,
    setRemoteMode: setRemoteMode,
    linkAccount: linkAccount,
    signOut: signOut,
    initializeAutoSync: initializeAutoSync,
    scheduleAutoSync: scheduleAutoSync,
    markPendingLocalChanges: markPendingLocalChanges,
    getManifestRecords: getManifestRecords,
    buildLocalPayloadScaffold: buildLocalPayloadScaffold,
    getSyncDebugSnapshot: getSyncDebugSnapshot,
    syncNow: syncNow
  };
})();
