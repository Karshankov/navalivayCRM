// Очистка кэшей выполняется только для админки (/admin).
// Для клиентской витрины кэш браузера и хэшированные чанки должны сохраняться
// для мгновенного тёплого старта SPA.
(function() {
  const isAdmin = window.location.pathname.startsWith('/admin');
  if (!isAdmin) {
    return;
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then(function(registrations) {
      for (const registration of registrations) {
        registration.unregister();
      }
    });
  }

  if ('caches' in window) {
    caches.keys().then(function(names) {
      for (const name of names) {
        caches.delete(name);
      }
    });
  }

  try {
    localStorage.clear();
  } catch (e) {}

  try {
    sessionStorage.clear();
  } catch (e) {}

  sessionStorage.setItem('cache_cleared', String(Date.now()));
})();
