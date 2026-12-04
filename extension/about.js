// The about page's script. It is a file of its own because an extension page may not run inline scripts,
// and the website's content policy does not allow them either.
(() => {
  // The version comes from the manifest in the extension, and from web-config.js on the website, so this
  // page never goes stale.
  let version = null;
  try { const m = chrome.runtime.getManifest(); version = { name: m.version_name || m.version, build: m.version }; } catch { /* not the extension */ }
  if (!version && window.__dcfVersion) version = window.__dcfVersion;
  if (version) {
    document.getElementById('ver').textContent = version.name;
    document.getElementById('release').textContent = version.name;
    document.getElementById('build').textContent = version.build;
  }
  if (window.__dcfWeb) document.getElementById('web-note').hidden = false;
  DCF_I18N.init().then(() => DCF_I18N.applyI18n(document));
})();
