// Offline support for the IPA Course. Network first, so visitors online always
// get the latest version; the saved copy is used only when the network fails.
const CACHE = 'ipa-course-v1';
const PAGE = './Interactive_IPA_Masterclass.html';
const ASSETS = [
    './ipa-course.css', './ipa-recognition-core.js', './ipa-course.webmanifest',
    './ipa-icon.svg', './ipa-icon-180.png', './ipa-icon-192.png', './ipa-icon-512.png',
];

// The host redirects the .html address to the one without it, and a browser
// rejects a saved redirected response for a page load, so save a plain copy.
async function save(cache, key, response) {
    if (!response.ok) return;
    const body = await response.blob();
    await cache.put(key, new Response(body, { headers: response.headers }));
}

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE)
            .then((cache) => Promise.all([PAGE, ...ASSETS].map(async (url) => {
                const response = await fetch(url, { cache: 'no-store' });
                if (!response.ok) throw new Error(`Could not save ${url}`);
                await save(cache, url, response);
            })))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys
                .filter((key) => key.startsWith('ipa-course-') && key !== CACHE)
                .map((key) => caches.delete(key))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;

    const path = new URL(request.url).pathname;
    const key = request.mode === 'navigate'
        ? PAGE
        : ASSETS.find((url) => new URL(url, self.location).pathname === path);
    if (!key) return;

    event.respondWith((async () => {
        const cache = await caches.open(CACHE);
        try {
            const response = await fetch(request, { cache: 'no-store' });
            if (response.ok) event.waitUntil(save(cache, key, response.clone()));
            return response;
        } catch (error) {
            const saved = await cache.match(key);
            if (saved) return saved;
            throw error;
        }
    })());
});
