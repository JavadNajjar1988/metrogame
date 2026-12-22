// Never reuse a previous user's workspace snapshot on a new document.
try {
  sessionStorage.removeItem('mg_bundle_v1');
  sessionStorage.removeItem('mg_sidebar_badges');
} catch {}
window.addEventListener('pageshow', event => {
  if (event.persisted) location.reload();
});
window.addEventListener('storage', event => {
  if (event.key === 'metroAccountChange') location.replace('/dashboard');
});
