// Service Worker بسيط: بيخلي التطبيق قابل للتثبيت ويحفظ ملفات الواجهة.
// عمداً مابيلمسش أي طلب لـ Supabase أو السيرفر أو الخرائط (بيانات لحظية ومالية).
const VERSION = 'v1'
const SHELL = `gharbia-shell-${VERSION}`
const ASSETS = `gharbia-assets-${VERSION}`

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(['/', '/manifest.json']))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== SHELL && k !== ASSETS).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return

  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return // لا نلمس طلبات الدومينات التانية

  // الصفحات: الشبكة أولاً، ولو أوفلاين نعرض آخر نسخة محفوظة
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone()
          caches.open(SHELL).then((cache) => cache.put('/', copy))
          return res
        })
        .catch(() => caches.match('/')),
    )
    return
  }

  // ملفات البناء (أسماؤها فيها hash) والأيقونات: من الكاش أولاً
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone()
              caches.open(ASSETS).then((cache) => cache.put(req, copy))
            }
            return res
          }),
      ),
    )
  }
})