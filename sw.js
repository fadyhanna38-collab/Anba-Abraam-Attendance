/* Service Worker - تشغيل البرنامج بدون إنترنت
   ارفع هذا الملف بجانب index.html في نفس المجلد على GitHub.
   عند أي تعديل مستقبلي كبير في index.html غيّر رقم VERSION ليتحدث التخزين على الأجهزة. */
const VERSION = 'v16';
const CACHE = 'anba-abram-' + VERSION;
const CORE = ['./', './index.html'];
const CDN_ASSETS = [
  'https://cdn.tailwindcss.com',
  'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js'
];
const CSS_ASSETS = [
  'https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&family=Inter:wght@400;600;700;800&display=swap',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css'
];
const ALLOWED_HOSTS = ['cdn.tailwindcss.com', 'cdn.jsdelivr.net', 'cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

async function precacheCss(cache, url) {
  try {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) return;
    const text = await res.clone().text();
    await cache.put(url, res);
    const urls = [...text.matchAll(/url\(([^)]+)\)/g)].map(m => m[1].replace(/['"]/g, '').trim()).filter(u => !u.startsWith('data:'));
    await Promise.all(urls.map(async u => {
      try {
        const abs = new URL(u, url).href;
        const r = await fetch(abs, { mode: 'no-cors' });
        await cache.put(abs, r);
      } catch (e) { /* تجاهل */ }
    }));
  } catch (e) { /* تجاهل */ }
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(CORE.map(u => cache.add(u).catch(() => {})));
    await Promise.all(CDN_ASSETS.map(async u => {
      try { await cache.put(u, await fetch(u, { mode: 'no-cors' })); } catch (e) { /* تجاهل */ }
    }));
    await Promise.all(CSS_ASSETS.map(u => precacheCss(cache, u)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('anba-abram-') && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  if (!sameOrigin && !ALLOWED_HOSTS.includes(url.hostname)) return; // Firebase وغيره يمرّ مباشرة للشبكة

  // الصفحة نفسها: الشبكة أولاً (لتصلك التحديثات) ثم النسخة المخزنة عند عدم وجود إنترنت
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const fresh = await fetch(req);
        if (fresh && fresh.ok) cache.put('./index.html', fresh.clone());
        return fresh;
      } catch (e) {
        return (await cache.match('./index.html')) || (await cache.match('./')) || Response.error();
      }
    })());
    return;
  }

  // باقي الملفات: من التخزين فوراً مع تحديثها في الخلفية
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(req, { ignoreSearch: sameOrigin });
    const network = fetch(req).then(res => {
      if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
      return res;
    }).catch(() => null);
    return cached || (await network) || Response.error();
  })());
});
