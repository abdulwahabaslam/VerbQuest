import { useEffect, useId, useRef, type InputHTMLAttributes, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AuthError } from '../../core/auth';
import { useAuth, type AuthValue } from '../../app/auth';

export const fieldClass =
  'w-full rounded-md border border-line bg-surface px-3 py-2 text-base aria-[invalid=true]:border-warn';

/** A labelled input. Its error is tied to it with aria-describedby and marks it aria-invalid. */
export function Field({
  label,
  error,
  hint,
  ...input
}: { label: string; error?: string | null; hint?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        className={fieldClass}
        aria-invalid={error ? true : undefined}
        aria-describedby={[hintId, errorId].filter(Boolean).join(' ') || undefined}
        {...input}
      />
      {hint ? (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-sm text-warn">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** A labelled checkbox; the label may contain links. Errors are tied to it like Field's. */
export function CheckboxField({
  children,
  error,
  checked,
  onChange,
}: {
  children: ReactNode;
  error?: string | null;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className="grid gap-1">
      <div className="flex items-start gap-3">
        <input
          id={id}
          type="checkbox"
          className="mt-1 h-4 w-4 shrink-0 accent-accent"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-invalid={error ? true : undefined}
          aria-describedby={errorId}
          required
        />
        <label htmlFor={id} className="text-sm">
          {children}
        </label>
      </div>
      {error ? (
        <p id={errorId} className="pl-7 text-sm text-warn">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Form-level error. role="alert" announces it, and focus moves to it so keyboard users land on it. */
export function FormError({ message }: { message: string | null }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (message) ref.current?.focus();
  }, [message]);
  if (!message) return null;
  return (
    <div ref={ref} role="alert" tabIndex={-1} className="card border-warn/60 p-3 text-sm text-warn outline-none focus:ring-2 focus:ring-warn/40">
      {message}
    </div>
  );
}

/** Polite confirmation (e.g. "check your inbox"). Takes focus so screen readers read it after the form goes away. */
export function FormNotice({ title, children }: { title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div ref={ref} role="status" tabIndex={-1} className="card p-5 outline-none focus:ring-2 focus:ring-accent/40">
      <h2 className="text-xl font-medium">{title}</h2>
      <div className="mt-2 text-muted">{children}</div>
    </div>
  );
}

export function errorText(e: unknown): string {
  if (e instanceof AuthError) return e.message;
  return 'Something went wrong. Try again in a moment.';
}

export const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

/** Absolute URL on this site, used for links inside account emails. */
export const siteUrl = (path: string) => new URL(path, window.location.origin).toString();

export function AccountShell({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <div className="max-w-md">
      <header className="mb-6">
        <h1 className="text-3xl font-medium tracking-tight">{title}</h1>
        {intro ? <p className="mt-2 text-muted">{intro}</p> : null}
      </header>
      {children}
    </div>
  );
}

type EnabledAuth = Extract<AuthValue, { enabled: true }>;

/** Renders children only when this build has accounts; otherwise explains that progress stays on this device. */
export function RequireAccounts({ title, children }: { title: string; children: (auth: EnabledAuth) => ReactNode }) {
  const auth = useAuth();
  if (!auth.enabled) {
    return (
      <AccountShell title={title}>
        <p className="text-muted">
          Accounts aren't available in this version of VerbQuest. Your progress is saved on this device.
        </p>
        <Link to="/dashboard" className="btn btn-primary mt-5">
          Go to the dashboard
        </Link>
      </AccountShell>
    );
  }
  if (!auth.ready) {
    return (
      <p role="status" className="text-muted">
        Checking your account…
      </p>
    );
  }
  return <>{children(auth)}</>;
}
