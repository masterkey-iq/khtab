'use strict';
/* خطب الجمعة — عمل دون اتصال للنصوص والواجهة (الصوت يُبث من الشبكة) */
const VERSION = 'khtab-v2';
const CORE = [
  '.', 'index.html', 'css/app.css', 'js/app.js', 'manifest.webmanifest',
  'assets/hero.jpg', 'assets/splash-scene.jpg',
  'assets/icon-192.png', 'assets/icon-512.png', 'assets/icon-maskable-512.png',
  'assets/apple-touch-icon.png', 'data/index.json'
];
const SERMONS = Array.from({ length: 45 }, (_, i) =>
  'data/sermon-' + String(i + 1).padStart(2, '0') + '.json');

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await cache.addAll(CORE);
    /* نصوص الخطب كلها وملف البحث: تُخزَّن في الخلفية دون حجب التثبيت */
    cache.addAll([...SERMONS, 'data/search.json']).catch(() => {});
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  /* الصوت: من الشبكة مباشرة (ملفات كبيرة، وتدعم طلبات النطاق) */
  if (url.pathname.includes('/audio/') || url.pathname.endsWith('.mp3')) return;
  if (url.origin !== self.location.origin) return; /* الخطوط وغيرها: شبكة ثم ذاكرة المتصفح */

  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const cached = await cache.match(e.request, { ignoreSearch: true });
    const network = fetch(e.request).then(res => {
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    }).catch(() => null);
    /* البيانات والواجهة: المخزَّن أولًا لسرعة الفتح، والتحديث في الخلفية */
    if (cached) { e.waitUntil(network); return cached; }
    const res = await network;
    if (res) return res;
    if (e.request.mode === 'navigate') return cache.match('index.html');
    return new Response('', { status: 504 });
  })());
});
