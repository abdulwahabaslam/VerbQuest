import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import { App } from './app/App';
import type { AppServices } from './app/providers';
import { createRepositories, createSupabaseServices, readSupabaseConfig } from './data';
import { exportProgress, importProgress } from './persistence';

/** Composition root: the only place that wires concrete implementations into the UI. */
async function start() {
  const container = document.getElementById('root');
  if (!container) throw new Error('Missing #root element');

  const supabaseConfig = readSupabaseConfig(import.meta.env);
  const [repositories, supabase] = await Promise.all([
    createRepositories(),
    supabaseConfig ? createSupabaseServices(supabaseConfig).catch(() => null) : null,
  ]);
  const services: AppServices = {
    auth: supabase?.auth ?? null,
    repositories,
    exportProgress: () => exportProgress(repositories.progress),
    importProgress: async (json) => {
      await importProgress(repositories.progress, json);
    },
  };

  createRoot(container).render(
    <StrictMode>
      <BrowserRouter>
        <App services={services} />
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
