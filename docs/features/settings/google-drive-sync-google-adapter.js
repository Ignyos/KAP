(function () {
  function getConfig() {
    return window.KaPGoogleDriveSyncGoogleConfig || null;
  }

  function getMode() {
    return 'google-drive';
  }

  async function readPayload(context) {
    var config = getConfig();
    if (!config || !config.adapter || typeof config.adapter.readPayload !== 'function') {
      return {
        found: false,
        revision: null,
        payload: null,
        updatedAt: null,
        unavailable: true,
        message: 'Google Drive adapter is not configured.'
      };
    }

    return config.adapter.readPayload(context);
  }

  async function writePayload(context, payload, options) {
    var config = getConfig();
    if (!config || !config.adapter || typeof config.adapter.writePayload !== 'function') {
      return {
        ok: false,
        conflict: false,
        unavailable: true,
        revision: null,
        message: 'Google Drive adapter is not configured.'
      };
    }

    return config.adapter.writePayload(context, payload, options || {});
  }

  window.KaPGoogleDriveSyncGoogleAdapter = {
    getMode: getMode,
    readPayload: readPayload,
    writePayload: writePayload
  };
})();
