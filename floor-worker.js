
const script='/JS/floor.js?v=9';
self.addEventListener('install',event=>event.waitUntil(
  caches.open('metro-floor9').then(cache=>cache.add(script)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  const req=event.request,u=new URL(req.url);
  if(u.origin!==location.origin || req.method!=='GET') return;
  if(u.pathname+u.search===script){
    event.respondWith(fetch(req).catch(()=>caches.match(script)));
  }else if(req.mode==='navigate' && ['/dashboard','/index.html','/buffet.html','/acounts.html','/console.html','/income.html','/invoice.html','/Debtors.html','/tournaments.html'].includes(u.pathname)){
    event.respondWith(fetch(req).catch(()=>new Response(
      '<!doctype html><html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>میزهای آفلاین</title><body data-recovery><p>برای بازیابی میزها، با همین زبانه متصل شوید.</p><script type="module" src="'+script+'"></script>',
      {headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})));
  }
});
