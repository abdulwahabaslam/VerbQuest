import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../app/auth';

/** Account status in Settings. Renders nothing when this build has no accounts. */
export function AccountSection() {
  const auth = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!auth.enabled) return null;

  const signOut = async () => {
    setBusy(true);
    setError(null);
    try {
      await auth.service.signOut();
    } catch {
      setError('Couldn\u2019t sign out. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section id="account" aria-labelledby="account-heading" className="card mb-6 p-5">
      <h2 id="account-heading" className="text-xl font-medium">
        Account
      </h2>
      {!auth.ready ? (
        <p role="status" className="mt-2 text-muted">
          Checking your account…
        </p>
      ) : auth.user ? (
        <>
          <p className="mt-2 text-muted">
            Signed in as <strong className="font-medium text-ink">{auth.user.email ?? 'your account'}</strong>.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" className="btn" onClick={signOut} disabled={busy}>
              {busy ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
          {error ? (
            <p role="alert" className="mt-3 text-sm text-warn">
              {error}
            </p>
          ) : null}
        </>
      ) : (
        <>
          <p className="mt-2 text-muted">
            Your progress is saved on this device only. Sign in to keep it on all your devices.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link to="/account/sign-in" className="btn btn-primary">
              Sign in
            </Link>
            <Link to="/account/sign-up" className="btn">
              Create an account
            </Link>
          </div>
        </>
      )}
    </section>
  );
}
