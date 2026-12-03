import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// One variable font file covers every weight we use (400–800): one download instead of four.
import '@fontsource-variable/nunito/wght.css';
import './styles/index.css';
import { createApi } from './api/client';
import { App } from './app/App';
import { initTheme } from './lib/theme';
import { reloadOnStaleChunks } from './lib/staleChunks';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');
initTheme();
reloadOnStaleChunks();
// The server adds ?in=1 right after a sign-in link (to spot browsers that drop the cookie): tidy it away.
if (new URLSearchParams(window.location.search).has('in')) {
  const url = new URL(window.location.href);
  url.searchParams.delete('in');
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
}

createRoot(root).render(
  <StrictMode>
    <App api={createApi()} />
  </StrictMode>,
);

// The old offline phrasebook registered a service worker; remove it (and its caches) where it lingers.
if ('serviceWorker' in navigator) {
  void navigator.serviceWorker
    .getRegistrations()
    .then((all) => Promise.all(all.map((r) => r.unregister())))
    .catch(() => undefined);
}
