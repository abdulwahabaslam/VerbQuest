import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, Outlet, Route, Routes } from 'react-router-dom';
import DashboardPage from '../features/dashboard/DashboardPage';
import { AuthProvider } from './auth';
import { Layout } from './Layout';
import { SyncBridge } from './sync';
import { ProgressProvider, ServicesProvider, type AppServices } from './providers';

// Each page except the dashboard (the usual first screen) is its own chunk, so starting the app downloads and
// parses only the code it shows. The landing page's drawing loads only when someone opens it.
const PAGES = {
  landing: () => import('../features/landing/LandingPage'),
  path: () => import('../features/learning-path/LearningPathPage'),
  topic: () => import('../features/learning-path/TopicPage'),
  verbs: () => import('../features/verb-explorer/VerbExplorerPage'),
  verb: () => import('../features/verb-detail/VerbDetailPage'),
  game: () => import('../features/games/GamePage'),
  settings: () => import('../features/settings/SettingsPage'),
  privacy: () => import('../features/privacy/PrivacyPage'),
  signIn: () => import('../features/account/SignInPage'),
  signUp: () => import('../features/account/SignUpPage'),
  resetPassword: () => import('../features/account/ResetPasswordPage'),
  newPassword: () => import('../features/account/NewPasswordPage'),
};
const LandingPage = lazy(PAGES.landing);
const LearningPathPage = lazy(PAGES.path);
const TopicPage = lazy(PAGES.topic);
const VerbExplorerPage = lazy(PAGES.verbs);
const VerbDetailPage = lazy(PAGES.verb);
const GamePage = lazy(PAGES.game);
const SettingsPage = lazy(PAGES.settings);
const PrivacyPage = lazy(PAGES.privacy);
const SignInPage = lazy(PAGES.signIn);
const SignUpPage = lazy(PAGES.signUp);
const ResetPasswordPage = lazy(PAGES.resetPassword);
const NewPasswordPage = lazy(PAGES.newPassword);

/** Fetches the main pages' code while the browser is idle, so the first visit to each opens straight away. */
function preloadPages() {
  for (const load of [PAGES.path, PAGES.topic, PAGES.game, PAGES.verbs, PAGES.verb, PAGES.settings]) {
    void load().catch(() => undefined);
  }
}

function NotFound() {
  return (
    <div>
      <h1 className="text-3xl font-medium">Page not found</h1>
      <p className="mt-2 text-muted">There's nothing at this address.</p>
      <Link to="/dashboard" className="btn btn-primary mt-5">
        Go to the dashboard
      </Link>
    </div>
  );
}

/** The services, or a function that starts loading them (main.tsx); tests pass them ready-made. */
export type ServicesSource = AppServices | (() => Promise<AppServices>);

type Boot = { status: 'loading' } | { status: 'ready'; services: AppServices } | { status: 'failed'; error: Error };

/**
 * Every page except the landing page needs the dataset index and saved progress. The loading state is kept here
 * rather than in a Suspense boundary: React keeps a Suspense fallback on screen for at least 300 ms, which would
 * delay every app start.
 */
function ServicesBoundary({ source }: { source: ServicesSource }) {
  const [boot, setBoot] = useState<Boot>(() =>
    typeof source === 'function' ? { status: 'loading' } : { status: 'ready', services: source },
  );

  useEffect(() => {
    if (typeof source !== 'function') return;
    let live = true;
    source().then(
      (services) => live && setBoot({ status: 'ready', services }),
      (e: unknown) => live && setBoot({ status: 'failed', error: e instanceof Error ? e : new Error(String(e)) }),
    );
    return () => {
      live = false;
    };
  }, [source]);

  // Once the app is showing, fetch the full verb data while the browser is idle, so the first game or verb page
  // opens without waiting. Skipped when the device asks to save data.
  const services = boot.status === 'ready' ? boot.services : null;
  useEffect(() => {
    if (!services || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
    const prefetch = () => {
      preloadPages();
      void services.repositories.verbs.getAllVerbs().catch(() => undefined);
    };
    if (typeof window.requestIdleCallback !== 'function') return;
    const handle = window.requestIdleCallback(prefetch, { timeout: 5000 });
    return () => window.cancelIdleCallback(handle);
  }, [services]);

  if (boot.status === 'failed') {
    return (
      <p role="alert" className="p-8">
        VerbQuest couldn't start: {boot.error.message}
      </p>
    );
  }
  if (boot.status === 'loading') {
    return (
      <p role="status" className="p-8 text-muted">
        Loading VerbQuest…
      </p>
    );
  }
  return (
    <ServicesProvider services={boot.services}>
      <AuthProvider service={boot.services.auth}>
        <ProgressProvider>
          <SyncBridge />
          <Outlet />
        </ProgressProvider>
      </AuthProvider>
    </ServicesProvider>
  );
}

export function App({ services }: { services: ServicesSource }) {
  return (
    <Routes>
      {/* The start page. It renders without the dataset, so it shows as soon as the app's code has loaded. */}
      <Route
        index
        element={
          <Suspense fallback={null}>
            <LandingPage />
          </Suspense>
        }
      />
      <Route element={<ServicesBoundary source={services} />}>
        <Route element={<Layout />}>
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="path" element={<LearningPathPage />} />
          <Route path="path/:topicId" element={<TopicPage />} />
          <Route path="verbs" element={<VerbExplorerPage />} />
          <Route path="verbs/:verbId" element={<VerbDetailPage />} />
          <Route path="play" element={<GamePage />} />
          <Route path="play/:gameId" element={<GamePage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="privacy" element={<PrivacyPage />} />
          <Route path="account/sign-in" element={<SignInPage />} />
          <Route path="account/sign-up" element={<SignUpPage />} />
          <Route path="account/reset-password" element={<ResetPasswordPage />} />
          <Route path="account/new-password" element={<NewPasswordPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Route>
    </Routes>
  );
}
