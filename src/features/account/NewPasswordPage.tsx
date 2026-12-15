import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { MIN_PASSWORD_LENGTH } from '../../core/auth';
import { AccountShell, Field, FormError, FormNotice, RequireAccounts, errorText } from './form';

/** Where the password-reset email lands. Supabase signs the user in from the link, then they choose a password. */
export default function NewPasswordPage() {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ password?: string; confirm?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  return (
    <RequireAccounts title="Choose a new password">
      {(auth) => {
        if (done) {
          return (
            <AccountShell title="Choose a new password">
              <FormNotice title="Password changed">
                <p>Your new password is saved and you're signed in.</p>
              </FormNotice>
              <Link to="/dashboard" className="btn btn-primary mt-5">
                Go to the dashboard
              </Link>
            </AccountShell>
          );
        }
        if (!auth.user) {
          return (
            <AccountShell title="Choose a new password">
              <p className="text-muted">
                This reset link has expired or was already used. Ask for a new one and use it within an hour.
              </p>
              <Link to="/account/reset-password" className="btn btn-primary mt-5">
                Send a new link
              </Link>
            </AccountShell>
          );
        }

        const submit = async (event: FormEvent) => {
          event.preventDefault();
          const errors: typeof fieldErrors = {};
          if (password.length < MIN_PASSWORD_LENGTH)
            errors.password = `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
          if (confirm !== password) errors.confirm = 'The passwords don’t match.';
          setFieldErrors(errors);
          if (Object.keys(errors).length) {
            setError('Check the highlighted fields.');
            return;
          }
          setError(null);
          setBusy(true);
          try {
            await auth.service.updatePassword(password);
            auth.clearRecovery();
            setDone(true);
          } catch (e) {
            setError(errorText(e));
          } finally {
            setBusy(false);
          }
        };

        return (
          <AccountShell title="Choose a new password" intro={`For ${auth.user.email ?? 'your account'}.`}>
            <form noValidate onSubmit={submit} className="grid gap-4" aria-label="Choose a new password">
              <FormError message={error} />
              <Field
                label="New password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
                error={fieldErrors.password}
                required
              />
              <Field
                label="Repeat new password"
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                error={fieldErrors.confirm}
                required
              />
              <button type="submit" className="btn btn-primary justify-self-start" disabled={busy}>
                {busy ? 'Saving…' : 'Save new password'}
              </button>
            </form>
          </AccountShell>
        );
      }}
    </RequireAccounts>
  );
}
