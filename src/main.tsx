import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// One variable font file covers every weight we use (400–800): one download instead of four.
import '@fontsource-variable/nunito/wght.css';
import './styles/index.css';
import { apiMode, createApi } from './api/client';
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

// Offline phrasebook (production, real backend only; dev servers and the demo build skip it).
if (import.meta.env.PROD && apiMode === 'http' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined);
  });
}
