import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import { App } from './app/App';
import type { AppServices } from './app/providers';
import { createRepositories, createSupabaseServices, readSupabaseConfig } from './data';
import { exportProgress, importProgress, IndexedDbStore } from './persistence';

/** Composition root: the only place that wires concrete implementations into the UI. */

const store = new IndexedDbStore();

/** Loads the dataset index and sets up accounts. Started once, on the first route that needs it. */
async function bootServices(): Promise<AppServices> {
  const supabaseConfig = readSupabaseConfig(import.meta.env);
  // Accounts code and the dataset index load in parallel; neither waits for the other.
  const supabase = supabaseConfig
    ? createSupabaseServices(supabaseConfig).catch((error: unknown) => {
        console.warn('Accounts unavailable, running local-only:', error);
        return null;
      })
    : Promise.resolve(null);
  const [repositories, cloud] = await Promise.all([
    createRepositories(undefined, store, supabase.then((s) => (s ? { store: s.progressStore } : undefined))),
    supabase,
  ]);
  return {
    auth: cloud?.auth ?? null,
    sync: repositories.sync,
    repositories,
    exportProgress: () => exportProgress(repositories.progress),
    importProgress: async (json) => {
      await importProgress(repositories.progress, json);
    },
  };
}

let services: Promise<AppServices> | null = null;
const loadServices = () => (services ??= bootServices());

async function start() {
  const container = document.getElementById('root');
  if (!container) throw new Error('Missing #root element');

  // Follow the system theme until saved progress (with the learner's own choice) has loaded.
  document.documentElement.classList.toggle('dark', window.matchMedia('(prefers-color-scheme: dark)').matches);

  // `/` is the landing page, which doesn't start the accounts code. Account emails sent before the dashboard moved
  // to `/dashboard` return to `/` with a code or token in the query or hash: forward them so sign-in completes.
  // Section links such as `/#faq` stay on the landing page.
  const { pathname, search, hash } = window.location;
  const authReturn = /[?#&](code|access_token|token_hash|error|error_description)=/.test(`${search}${hash}`);
  if (pathname === '/' && authReturn) window.history.replaceState(null, '', `/dashboard${search}${hash}`);

  // The landing page needs no services: fetch the dataset index once the page has loaded and the browser is idle,
  // so "Start learning" opens quickly without slowing the first paint.
  if (window.location.pathname === '/') {
    const prefetch = () => void loadServices().catch(() => undefined);
    const warm = () => ('requestIdleCallback' in window ? window.requestIdleCallback(prefetch) : setTimeout(prefetch, 1000));
    if (document.readyState === 'complete') warm();
    else window.addEventListener('load', warm, { once: true });
  }

  createRoot(container).render(
    <StrictMode>
      <BrowserRouter>
        <App services={loadServices} />
      </BrowserRouter>
    </StrictMode>,
  );
}

start().catch((error: unknown) => {
  const container = document.getElementById('root');
  if (container) {
    container.textContent = `VerbQuest couldn't start: ${error instanceof Error ? error.message : String(error)}`;
  }
});
