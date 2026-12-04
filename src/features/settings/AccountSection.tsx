import { Download } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../app/auth';
import { useServices } from '../../app/providers';
import { buildPersonalDataExport } from '../../core/account';
import { toLocalDateString } from '../../core/util/dates';
import { Field, FormError, errorText } from '../account/form';

function downloadJson(json: string, filename: string) {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** Account status, data download and deletion in Settings. Renders nothing when this build has no accounts. */
export function AccountSection() {
  const auth = useAuth();
  const { sync, repositories } = useServices();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleted, setDeleted] = useState(false);
  if (!auth.enabled) return null;

  const signOut = async () => {
    setBusy(true);
    setMessage(null);
    try {
      if (sync) {
        // Upload anything outstanding first; progress is removed from this device on sign-out.
        const saved = await sync.flush();
        if (
          !saved &&
          !window.confirm(
            'Some of your progress hasn’t been uploaded to your account yet. Signing out now removes it from this device. Sign out anyway?',
          )
        ) {
          return;
        }
        await sync.forgetDevice();
      }
      await auth.service.signOut();
    } catch {
      setMessage({ kind: 'error', text: 'Couldn’t sign out. Check your connection and try again.' });
    } finally {
      setBusy(false);
    }
  };

  const downloadMyData = async () => {
    if (!auth.user) return;
    setBusy(true);
    setMessage(null);
    try {
      const cloud = sync ? await sync.getCloudCopy() : null;
      const data = buildPersonalDataExport(auth.user, await repositories.progress.getProgress(), cloud, new Date());
      downloadJson(JSON.stringify(data, null, 2), `verbquest-my-data-${toLocalDateString(new Date())}.json`);
      setMessage({ kind: 'ok', text: 'Your data has been downloaded.' });
    } catch {
      setMessage({ kind: 'error', text: 'Couldn’t fetch your account data. Check your connection and try again.' });
    } finally {
      setBusy(false);
    }
  };

  const deleteAccount = async (event: FormEvent) => {
    event.preventDefault();
    if (!password) {
      setDeleteError('Enter your password to confirm.');
      return;
    }
    setBusy(true);
    setDeleteError(null);
    try {
      await auth.service.verifyPassword(password);
      await auth.service.deleteAccount();
      // The account is gone: clear this device first, so sign-out has nothing left to keep.
      await sync?.forgetDevice();
      await auth.service.signOut().catch(() => undefined);
      setDeleted(true);
      setDeleting(false);
      setPassword('');
    } catch (e) {
      setDeleteError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const status = message ? (
    <p role={message.kind === 'error' ? 'alert' : 'status'} className={`mt-3 text-sm ${message.kind === 'error' ? 'text-warn' : 'text-good'}`}>
      {message.text}
    </p>
  ) : null;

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
          <p className="mt-2 max-w-prose text-muted">
            Signed in as <strong className="font-medium text-ink">{auth.user.email ?? 'your account'}</strong>. Your
            progress is saved on this device and in your account. Signing out removes it from this device only.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" className="btn" onClick={() => void signOut()} disabled={busy}>
              Sign out
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => void downloadMyData()} disabled={busy}>
              <Download size={16} aria-hidden /> Download my data
            </button>
            <button
              type="button"
              className="btn btn-quiet text-warn"
              aria-expanded={deleting}
              aria-controls="delete-account"
              onClick={() => {
                setDeleting((d) => !d);
                setDeleteError(null);
              }}
            >
              Delete account…
            </button>
          </div>
          {status}
          {deleting ? (
            <form
              id="delete-account"
              noValidate
              onSubmit={(e) => void deleteAccount(e)}
              aria-label="Delete account"
              className="mt-5 grid max-w-md gap-4 border-t border-line pt-5"
            >
              <p className="text-sm">
                This permanently deletes your account and all progress stored in it. It can't be undone. Progress on
                this device is removed too; download your data first if you want a copy.
              </p>
              <FormError message={deleteError} />
              <Field
                label="Your password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <div className="flex flex-wrap gap-3">
                <button type="submit" className="btn btn-primary bg-warn" disabled={busy}>
                  {busy ? 'Deleting…' : 'Delete my account permanently'}
                </button>
                <button type="button" className="btn btn-quiet" onClick={() => setDeleting(false)} disabled={busy}>
                  Cancel
                </button>
              </div>
            </form>
          ) : null}
        </>
      ) : (
        <>
          {deleted ? (
            <p role="status" className="mt-2 font-medium text-good">
              Your account and its progress have been deleted.
            </p>
          ) : null}
          <p className="mt-2 max-w-prose text-muted">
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
          {status}
        </>
      )}
      <p className="mt-4 text-sm text-muted">
        <Link to="/privacy" className="underline underline-offset-2">
          Privacy policy
        </Link>
      </p>
    </section>
  );
}
