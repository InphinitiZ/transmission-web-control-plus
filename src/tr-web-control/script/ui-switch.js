// Store the preference per Web UI directory. Explicit entry files always open,
// so index.html remains a recovery route even when modern.html fails to load.
(function () {
  const key = 'twc.ui.' + new URL('.', location.href).pathname;
  const mode = document.documentElement.dataset.live ? 'modern' : 'classic';
  try {
    if (location.pathname.endsWith('/') && localStorage.getItem(key) === 'modern') {
      location.replace('modern.html');
      return;
    }
    localStorage.setItem(key, mode);
  } catch { /* Explicit links work when browser storage is unavailable. */ }
})();
