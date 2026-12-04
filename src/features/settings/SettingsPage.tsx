import { Download, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../app/auth';
import { useProgress, useRepositories, useServices } from '../../app/providers';
import type { Preferences } from '../../core/types';
import { toLocalDateString } from '../../core/util/dates';
import { languageLabel } from '../shared/translation';
import { PageHeader } from '../shared/ui';
import { useAsync } from '../shared/useAsync';
import { AccountSection } from './AccountSection';

const THEMES: { value: Preferences['theme']; label: string }[] = [
  { value: 'system', label: 'Match my device' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const GOALS = [20, 50, 100, 200];

export default function SettingsPage() {
  const repos = useRepositories();
  const services = useServices();
  const auth = useAuth();
  const signedIn = auth.enabled && auth.user !== null;
  const { progress, update, reload, reset } = useProgress();
  const languages = useAsync(() => repos.translations.getAvailableLanguages(), [repos]);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const setPreference = (patch: Partial<Preferences>) =>
    update((p) => ({ ...p, preferences: { ...p.preferences, ...patch } }));

  const download = async () => {
    try {
      const json = await services.exportProgress();
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `verbquest-progress-${toLocalDateString(new Date())}.json`;
      link.click();
      URL.revokeObjectURL(url);
      setMessage({ kind: 'ok', text: 'Progress exported.' });
    } catch (e) {
      setMessage({ kind: 'error', text: `Export failed: ${e instanceof Error ? e.message : String(e)}` });
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (!window.confirm('Importing replaces your current progress. Continue?')) {
      if (fileInput.current) fileInput.current.value = '';
      return;
    }
    try {
      await services.importProgress(await file.text());
      await reload();
      setMessage({ kind: 'ok', text: 'Progress imported.' });
    } catch (e) {
      setMessage({ kind: 'error', text: `Import failed: ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const onReset = async () => {
    if (!window.confirm('This deletes all XP, streaks and verb stats on this device. Continue?')) return;
    await reset();
    setMessage({ kind: 'ok', text: 'Progress reset.' });
  };

  const field = 'rounded-md border border-line bg-surface px-3 py-2 text-sm';

  return (
    <div>
      <PageHeader title="Settings" />

      <AccountSection />

      <section aria-labelledby="prefs" className="card mb-6 p-5">
        <h2 id="prefs" className="text-xl font-medium">
          Preferences
        </h2>

        <div className="mt-4 grid gap-1.5">
          <label htmlFor="language" className="text-sm font-medium">
            Translation language
          </label>
          <select
            id="language"
            className={field}
            value={progress.preferences.translationLanguage}
            onChange={(e) => void setPreference({ translationLanguage: e.target.value })}
          >
            {(languages.data ?? ['en']).map((code) => (
              <option key={code} value={code}>
                {languageLabel(code)}
              </option>
            ))}
          </select>
          <p className="text-sm text-muted">
            German is always the language you learn. Verbs without a translation in your language show English.
          </p>
        </div>

        <fieldset className="mt-5">
          <legend className="text-sm font-medium">Theme</legend>
          <div className="mt-1.5 flex flex-wrap gap-4">
            {THEMES.map((t) => (
              <label key={t.value} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="theme"
                  checked={progress.preferences.theme === t.value}
                  onChange={() => void setPreference({ theme: t.value })}
                />
                {t.label}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="mt-5 grid gap-1.5">
          <label htmlFor="goal" className="text-sm font-medium">
            Daily goal
          </label>
          <select
            id="goal"
            className={field}
            value={progress.dailyGoal.targetXp}
            onChange={(e) => {
              const targetXp = Number(e.target.value); // read now: the controlled select is reset before the async updater runs
              void update((p) => ({ ...p, dailyGoal: { ...p.dailyGoal, targetXp } }));
            }}
          >
            {[...new Set([...GOALS, progress.dailyGoal.targetXp])]
              .sort((a, b) => a - b)
              .map((xp) => (
                <option key={xp} value={xp}>
                  {xp} XP
                </option>
              ))}
          </select>
        </div>
      </section>

      <section aria-labelledby="data" className="card p-5">
        <h2 id="data" className="text-xl font-medium">
          Your data
        </h2>
        <p className="mt-2 max-w-prose text-sm text-muted">
          {signedIn
            ? 'Progress is saved in this browser and in your account. Export it to keep your own backup.'
            : 'Progress is stored only in this browser. Export it to back it up or move it to another device.'}{' '}
          <Link to="/privacy" className="underline underline-offset-2">
            Privacy policy
          </Link>
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" className="btn btn-quiet" onClick={() => void download()}>
            <Download size={16} aria-hidden /> Export progress
          </button>
          <button type="button" className="btn btn-quiet" onClick={() => fileInput.current?.click()}>
            <Upload size={16} aria-hidden /> Import progress
          </button>
          <button type="button" className="btn btn-quiet text-warn" onClick={() => void onReset()}>
            <Trash2 size={16} aria-hidden /> Reset progress
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            aria-label="Choose a progress file to import"
            tabIndex={-1}
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
        </div>
        {message ? (
          <p
            role={message.kind === 'error' ? 'alert' : 'status'}
            className={`mt-4 text-sm ${message.kind === 'error' ? 'text-warn' : 'text-good'}`}
          >
            {message.text}
          </p>
        ) : null}
      </section>
    </div>
  );
}
