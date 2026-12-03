/**
 * After a new deploy, a tab that was opened before it still asks for the old, now-removed code
 * chunks. Vite reports that as `vite:preloadError`: reload once to pick up the new version, instead
 * of showing an error. A short guard stops a reload loop if the chunk is missing for another reason.
 */
const KEY = 'elsa.chunkReloadAt';
const GUARD_MS = 30_000;

export function shouldReload(now: number, last: string | null): boolean {
  const at = last ? Number(last) : 0;
  return !Number.isFinite(at) || now - at > GUARD_MS;
}

export function reloadOnStaleChunks(win: Window = window): void {
  win.addEventListener('vite:preloadError', (event) => {
    let last: string | null = null;
    try {
      last = win.sessionStorage.getItem(KEY);
    } catch {
      // storage blocked: reload anyway, the guard just can't apply
    }
    if (!shouldReload(Date.now(), last)) return; // let the route's error screen show
    event.preventDefault();
    try {
      win.sessionStorage.setItem(KEY, String(Date.now()));
    } catch {
      // ignore
    }
    win.location.reload();
  });
}
