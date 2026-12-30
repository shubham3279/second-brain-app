// Keeps the app itself on the device so it opens offline. Change V on every release.
const V = 'app-12', FILES = ['./', 'app.js', 'lib.js', 'md.js', 'store.js', 'style.css', 'notes.js', 'editor.js', 'graph.js', 'vendor/editor.js', 'vendor/katex.css', 'vendor/fonts/KaTeX_AMS-Regular.woff2', 'vendor/fonts/KaTeX_Caligraphic-Bold.woff2', 'vendor/fonts/KaTeX_Caligraphic-Regular.woff2', 'vendor/fonts/KaTeX_Fraktur-Bold.woff2', 'vendor/fonts/KaTeX_Fraktur-Regular.woff2', 'vendor/fonts/KaTeX_Main-Bold.woff2', 'vendor/fonts/KaTeX_Main-BoldItalic.woff2', 'vendor/fonts/KaTeX_Main-Italic.woff2', 'vendor/fonts/KaTeX_Main-Regular.woff2', 'vendor/fonts/KaTeX_Math-BoldItalic.woff2', 'vendor/fonts/KaTeX_Math-Italic.woff2', 'vendor/fonts/KaTeX_SansSerif-Bold.woff2', 'vendor/fonts/KaTeX_SansSerif-Italic.woff2', 'vendor/fonts/KaTeX_SansSerif-Regular.woff2', 'vendor/fonts/KaTeX_Script-Regular.woff2', 'vendor/fonts/KaTeX_Size1-Regular.woff2', 'vendor/fonts/KaTeX_Size2-Regular.woff2', 'vendor/fonts/KaTeX_Size3-Regular.woff2', 'vendor/fonts/KaTeX_Size4-Regular.woff2', 'vendor/fonts/KaTeX_Typewriter-Regular.woff2', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('app-') && x !== V).map(x => caches.delete(x)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(V).then(c => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
// Tapping a reminder brings Pie to the front.
addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(clients.matchAll({ type: 'window' }).then(l => l[0] ? l[0].focus() : clients.openWindow('./#today'))); });
