(function () {
  var DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
  var DRIVE_UPLOAD_API_BASE = 'https://www.googleapis.com/upload/drive/v3';
  var DEFAULT_FILE_PREFIX = 'kap-sync';
  var DEFAULT_ROOT_FOLDER_NAME = 'IgnyosApps';

  function getConfig() {
    var fromAppSettings = window.KaPAppSettings && window.KaPAppSettings.googleDriveSync
      ? window.KaPAppSettings.googleDriveSync
      : {};
    var fromRuntime = window.KaPGoogleDriveSyncGoogleConfig || {};
    return Object.assign({}, fromAppSettings, fromRuntime);
  }

  function normalizeSegment(value) {
    return String(value || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '_');
  }

  function escapeDriveQueryValue(value) {
    return String(value || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function getAccessToken(context) {
    var token = context && context.accessToken ? String(context.accessToken).trim() : '';
    return token;
  }

  function buildSyncKey(context) {
    var appId = normalizeSegment(context && context.appId || 'kap');
    var environment = normalizeSegment(context && context.environment || 'prod');
    var account = normalizeSegment(context && context.accountEmail || 'anonymous');
    return appId + '__' + environment + '__' + account;
  }

  function buildFileName(context) {
    var config = getConfig();
    var prefix = normalizeSegment(config.filePrefix || DEFAULT_FILE_PREFIX) || DEFAULT_FILE_PREFIX;
    var key = buildSyncKey(context);
    return prefix + '__' + key + '.json';
  }

  function getRootFolderName() {
    var config = getConfig();
    var candidate = String(config.rootFolderName || DEFAULT_ROOT_FOLDER_NAME).trim();
    return candidate || DEFAULT_ROOT_FOLDER_NAME;
  }

  function getAppFolderName(context) {
    return normalizeSegment(context && context.appId || 'kap');
  }

  function getEnvironmentFolderName(context) {
    return normalizeSegment(context && context.environment || 'prod');
  }

  function buildAppProperties(context) {
    return {
      kapSyncKey: buildSyncKey(context),
      kapAppId: normalizeSegment(context && context.appId || 'kap'),
      kapEnvironment: normalizeSegment(context && context.environment || 'prod')
    };
  }

  async function parseJsonResponse(response) {
    var text = await response.text();
    if (!text) {
      return null;
    }

    try {
      return JSON.parse(text);
    } catch (_parseError) {
      return null;
    }
  }

  function createUnavailableResult(message) {
    return {
      found: false,
      revision: null,
      payload: null,
      updatedAt: null,
      unavailable: true,
      message: message
    };
  }

  function createWriteUnavailableResult(message) {
    return {
      ok: false,
      conflict: false,
      unavailable: true,
      revision: null,
      message: message
    };
  }

  async function driveRequest(path, options, accessToken) {
    var requestOptions = options && typeof options === 'object' ? options : {};
    var headers = Object.assign({}, requestOptions.headers || {}, {
      Authorization: 'Bearer ' + accessToken
    });

    return fetch(path, Object.assign({}, requestOptions, {
      headers: headers
    }));
  }

  async function findFolderByName(name, parentId, accessToken) {
    var safeName = escapeDriveQueryValue(name);
    var safeParent = escapeDriveQueryValue(parentId || 'root');
    var queryParts = [
      "trashed = false",
      "mimeType = 'application/vnd.google-apps.folder'",
      "name = '" + safeName + "'",
      "'" + safeParent + "' in parents",
      "'me' in owners"
    ];
    var query = queryParts.join(' and ');
    var url = DRIVE_API_BASE + '/files'
      + '?q=' + encodeURIComponent(query)
      + '&spaces=drive'
      + '&corpora=user'
      + '&includeItemsFromAllDrives=false'
      + '&supportsAllDrives=false'
      + '&pageSize=1'
      + '&orderBy=modifiedTime desc'
      + '&fields=' + encodeURIComponent('files(id,name,modifiedTime)');

    var response = await driveRequest(url, {
      method: 'GET'
    }, accessToken);

    if (!response.ok) {
      var errorPayload = await parseJsonResponse(response);
      var reason = errorPayload && errorPayload.error && errorPayload.error.message
        ? String(errorPayload.error.message)
        : 'Unable to query Google Drive folders.';
      throw new Error(reason);
    }

    var body = await parseJsonResponse(response);
    var files = body && Array.isArray(body.files) ? body.files : [];
    return files.length ? files[0] : null;
  }

  async function createFolder(name, parentId, accessToken) {
    var metadata = {
      name: String(name || '').trim(),
      mimeType: 'application/vnd.google-apps.folder',
      parents: [String(parentId || 'root')]
    };

    var url = DRIVE_API_BASE + '/files'
      + '?fields=' + encodeURIComponent('id,name,modifiedTime')
      + '&supportsAllDrives=false';
    var response = await driveRequest(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8'
      },
      body: JSON.stringify(metadata)
    }, accessToken);

    if (!response.ok) {
      var errorPayload = await parseJsonResponse(response);
      var reason = errorPayload && errorPayload.error && errorPayload.error.message
        ? String(errorPayload.error.message)
        : 'Unable to create Google Drive folder.';
      throw new Error(reason);
    }

    return parseJsonResponse(response);
  }

  async function ensureFolder(name, parentId, accessToken) {
    var existing = await findFolderByName(name, parentId, accessToken);
    if (existing && existing.id) {
      return existing.id;
    }

    var created = await createFolder(name, parentId, accessToken);
    if (!created || !created.id) {
      throw new Error('Unable to create required Google Drive folder.');
    }

    return String(created.id);
  }

  async function ensureAppNamespaceFolder(context, accessToken) {
    var rootFolderId = await ensureFolder(getRootFolderName(), 'root', accessToken);
    var appFolderId = await ensureFolder(getAppFolderName(context), rootFolderId, accessToken);
    var environmentFolderId = await ensureFolder(getEnvironmentFolderName(context), appFolderId, accessToken);
    return environmentFolderId;
  }

  async function findSyncFile(context, accessToken, parentFolderId) {
    var fileName = buildFileName(context);
    var appProperties = buildAppProperties(context);
    var safeParent = escapeDriveQueryValue(parentFolderId || 'root');
    var queryParts = [
      "trashed = false",
      "name = '" + escapeDriveQueryValue(fileName) + "'",
      "'" + safeParent + "' in parents",
      "'me' in owners",
      "appProperties has { key='kapSyncKey' and value='" + escapeDriveQueryValue(appProperties.kapSyncKey) + "' }"
    ];
    var query = queryParts.join(' and ');
    var url = DRIVE_API_BASE + '/files'
      + '?q=' + encodeURIComponent(query)
      + '&spaces=drive'
      + '&corpora=user'
      + '&includeItemsFromAllDrives=false'
      + '&supportsAllDrives=false'
      + '&pageSize=1'
      + '&orderBy=modifiedTime desc'
      + '&fields=' + encodeURIComponent('files(id,name,modifiedTime,version,headRevisionId)');

    var response = await driveRequest(url, {
      method: 'GET'
    }, accessToken);

    if (!response.ok) {
      var errorPayload = await parseJsonResponse(response);
      var reason = errorPayload && errorPayload.error && errorPayload.error.message
        ? String(errorPayload.error.message)
        : 'Unable to query Google Drive.';
      throw new Error(reason);
    }

    var body = await parseJsonResponse(response);
    var files = body && Array.isArray(body.files) ? body.files : [];
    if (!files.length) {
      return null;
    }

    return files[0];
  }

  async function readDriveFileContent(fileId, accessToken) {
    var url = DRIVE_API_BASE + '/files/' + encodeURIComponent(fileId)
      + '?alt=media'
      + '&supportsAllDrives=false';
    var response = await driveRequest(url, {
      method: 'GET'
    }, accessToken);

    if (!response.ok) {
      var errorPayload = await parseJsonResponse(response);
      var reason = errorPayload && errorPayload.error && errorPayload.error.message
        ? String(errorPayload.error.message)
        : 'Unable to read Google Drive file contents.';
      throw new Error(reason);
    }

    var text = await response.text();
    if (!text) {
      return null;
    }

    try {
      return JSON.parse(text);
    } catch (_parseError) {
      throw new Error('Google Drive sync file content is not valid JSON.');
    }
  }

  function buildMultipartBody(metadata, payload, boundary) {
    var metadataJson = JSON.stringify(metadata);
    var payloadJson = JSON.stringify(payload);
    return [
      '--' + boundary,
      'Content-Type: application/json; charset=UTF-8',
      '',
      metadataJson,
      '--' + boundary,
      'Content-Type: application/json; charset=UTF-8',
      '',
      payloadJson,
      '--' + boundary + '--',
      ''
    ].join('\r\n');
  }

  async function upsertDriveFile(context, existingFile, payload, accessToken, parentFolderId) {
    var appProperties = buildAppProperties(context);
    var metadata = {
      name: buildFileName(context),
      mimeType: 'application/json',
      appProperties: appProperties
    };
    if (!existingFile && parentFolderId) {
      metadata.parents = [String(parentFolderId)];
    }

    var boundary = 'kap_drive_boundary_' + Date.now();
    var body = buildMultipartBody(metadata, payload, boundary);
    var isUpdate = !!(existingFile && existingFile.id);
    var path = isUpdate
      ? DRIVE_UPLOAD_API_BASE + '/files/' + encodeURIComponent(existingFile.id)
      : DRIVE_UPLOAD_API_BASE + '/files';
    var url = path
      + '?uploadType=multipart'
      + '&fields=' + encodeURIComponent('id,modifiedTime,version,headRevisionId')
      + '&supportsAllDrives=false';

    var response = await driveRequest(url, {
      method: isUpdate ? 'PATCH' : 'POST',
      headers: {
        'Content-Type': 'multipart/related; boundary=' + boundary
      },
      body: body
    }, accessToken);

    if (!response.ok) {
      var errorPayload = await parseJsonResponse(response);
      var reason = errorPayload && errorPayload.error && errorPayload.error.message
        ? String(errorPayload.error.message)
        : 'Unable to write Google Drive sync data.';
      throw new Error(reason);
    }

    return parseJsonResponse(response);
  }

  function getMode() {
    return 'google-drive';
  }

  async function readPayload(context) {
    var accessToken = getAccessToken(context);
    if (!accessToken) {
      return createUnavailableResult('Google authentication is required before syncing.');
    }

    try {
      var parentFolderId = await ensureAppNamespaceFolder(context, accessToken);
      var file = await findSyncFile(context, accessToken, parentFolderId);
      if (!file || !file.id) {
        return {
          found: false,
          revision: null,
          payload: null,
          updatedAt: null
        };
      }

      var payload = await readDriveFileContent(file.id, accessToken);
      return {
        found: true,
        revision: file.version || file.headRevisionId || null,
        payload: payload ? clone(payload) : null,
        updatedAt: file.modifiedTime || null
      };
    } catch (error) {
      return createUnavailableResult(error && error.message
        ? String(error.message)
        : 'Google Drive sync is temporarily unavailable.');
    }
  }

  async function writePayload(context, payload, options) {
    var accessToken = getAccessToken(context);
    if (!accessToken) {
      return createWriteUnavailableResult('Google authentication is required before syncing.');
    }

    var writeOptions = options && typeof options === 'object' ? options : {};
    var expectedRevision = writeOptions.expectedRevision == null
      ? null
      : String(writeOptions.expectedRevision);

    try {
      var parentFolderId = await ensureAppNamespaceFolder(context, accessToken);
      var existingFile = await findSyncFile(context, accessToken, parentFolderId);
      var currentRevision = existingFile && (existingFile.version || existingFile.headRevisionId)
        ? String(existingFile.version || existingFile.headRevisionId)
        : null;

      if (expectedRevision !== currentRevision) {
        return {
          ok: false,
          conflict: true,
          revision: currentRevision,
          message: 'Remote revision changed before write completed.'
        };
      }

      var writeMeta = await upsertDriveFile(context, existingFile, payload, accessToken, parentFolderId);
      var nextRevision = writeMeta && (writeMeta.version || writeMeta.headRevisionId)
        ? String(writeMeta.version || writeMeta.headRevisionId)
        : null;
      var updatedAt = writeMeta && writeMeta.modifiedTime
        ? String(writeMeta.modifiedTime)
        : new Date().toISOString();

      return {
        ok: true,
        conflict: false,
        revision: nextRevision,
        updatedAt: updatedAt
      };
    } catch (error) {
      return createWriteUnavailableResult(error && error.message
        ? String(error.message)
        : 'Google Drive sync is temporarily unavailable.');
    }
  }

  window.KaPGoogleDriveSyncGoogleAdapter = {
    getMode: getMode,
    readPayload: readPayload,
    writePayload: writePayload
  };
})();
