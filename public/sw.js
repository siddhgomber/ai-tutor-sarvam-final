/*
 * VANI no longer uses a service worker (it kept the old offline phrasebook). This one only cleans up
 * after the old one on phones that still have it: it deletes VANI's caches and unregisters itself.
 */
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('elsa-')).map((k) => caches.delete(k))))
      .then(() => self.registration.unregister()),
  );
});
