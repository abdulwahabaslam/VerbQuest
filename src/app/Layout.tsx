import { Gamepad2, Library, Route as RouteIcon, Settings, Home, type LucideIcon } from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';

const NAV: { to: string; label: string; icon: LucideIcon; end?: boolean }[] = [
  { to: '/', label: 'Dashboard', icon: Home, end: true },
  { to: '/path', label: 'Path', icon: RouteIcon },
  { to: '/play', label: 'Practice', icon: Gamepad2 },
  { to: '/verbs', label: 'Verbs', icon: Library },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function Layout() {
  return (
    <div className="min-h-screen md:grid md:grid-cols-[15rem_1fr]">
      <aside className="hidden border-r border-line bg-surface md:block">
        <div className="sticky top-0 flex h-screen flex-col px-4 py-6">
          <p className="px-3 font-display text-2xl font-medium tracking-tight">VerbQuest</p>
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
        </div>
      </aside>

      <main className="w-full max-w-5xl px-4 pb-28 pt-6 md:px-12 md:pb-12 md:pt-10">
        <Outlet />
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
