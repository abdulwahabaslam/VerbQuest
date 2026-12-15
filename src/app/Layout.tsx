import { CircleUser, Gamepad2, Library, Route as RouteIcon, Settings, Home, type LucideIcon } from 'lucide-react';
import { Suspense } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { Loading } from '../features/shared/ui';
import { useAuth } from './auth';
import { SyncNotice, SyncStatus } from './sync';

const NAV: { to: string; label: string; icon: LucideIcon; end?: boolean }[] = [
  { to: '/dashboard', label: 'Dashboard', icon: Home },
  { to: '/path', label: 'Path', icon: RouteIcon },
  { to: '/play', label: 'Practice', icon: Gamepad2 },
  { to: '/verbs', label: 'Verbs', icon: Library },
  { to: '/settings', label: 'Settings', icon: Settings },
];

/** Sidebar footer: who is signed in, or a way to sign in. Hidden when this build has no accounts. */
function AccountLink() {
  const auth = useAuth();
  if (!auth.enabled || !auth.ready) return null;
  return (
    <Link
      to={auth.user ? '/settings#account' : '/account/sign-in'}
      className="mt-auto flex items-center gap-3 rounded-md px-3 py-2 text-sm text-muted hover:bg-raised hover:text-ink"
    >
      <CircleUser size={18} aria-hidden />
      <span className="min-w-0 truncate">{auth.user ? auth.user.email ?? 'Your account' : 'Sign in'}</span>
    </Link>
  );
}

export function Layout() {
  return (
    <div className="min-h-screen md:grid md:grid-cols-[15rem_1fr]">
      <aside className="hidden border-r border-line bg-surface md:block">
        <div className="sticky top-0 flex h-screen flex-col px-4 py-6">
          <Link to="/" className="px-3 font-display text-2xl font-medium tracking-tight">
            VerbQuest
          </Link>
          <nav aria-label="Main" className="mt-8 flex flex-col gap-1">
            {NAV.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                    isActive ? 'bg-raised text-ink ring-1 ring-inset ring-line' : 'text-muted hover:bg-raised hover:text-ink'
                  }`
                }
              >
                <Icon size={18} aria-hidden />
                {label}
              </NavLink>
            ))}
          </nav>
          <AccountLink />
        </div>
      </aside>

      <main className="w-full max-w-5xl px-4 pb-28 pt-6 md:px-12 md:pb-12 md:pt-10">
        <SyncStatus />
        <SyncNotice />
        {/* Pages load their code on first visit; navigation keeps the current page up meanwhile. */}
        <Suspense fallback={<Loading />}>
          <Outlet />
        </Suspense>
        <footer className="mt-12 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-4 text-sm text-muted">
          <Link to="/privacy" className="underline underline-offset-2 hover:text-ink">
            Privacy
          </Link>
          <Link to="/" className="underline underline-offset-2 hover:text-ink">
            About VerbQuest
          </Link>
          <span>No ads, analytics or tracking.</span>
        </footer>
      </main>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-5 border-t border-line bg-surface md:hidden"
      >
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex flex-col items-center gap-1 py-2.5 text-xs font-medium ${isActive ? 'text-accent' : 'text-muted'}`
            }
          >
            <Icon size={20} aria-hidden />
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
