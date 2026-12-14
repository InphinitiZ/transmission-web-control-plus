// Both classic entries use the same storage guards as the UI switch. Browsers
// may deny access to localStorage itself or allow reads but reject writes.
var twcStorage = {
  get(key, fallback) {
    try {
      return localStorage.getItem(key) ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch { /* The current page still works without saved preferences. */ }
  },
};

(function () {
  const key = 'twc.ui.' + new URL('.', location.href).pathname;
  const mode = document.documentElement.dataset.live ? 'modern' : 'classic';
  // Explicit files always open, so index.html remains a recovery route.
  if (mode === 'classic' && location.pathname.endsWith('/') && twcStorage.get(key) === 'modern') {
    document.documentElement.dataset.restoringUi = 'modern';
    location.replace('modern.html');
    return;
  }
  twcStorage.set(key, mode);
  // Back/Forward may restore a document without re-running this script.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) twcStorage.set(key, mode);
  });
})();
