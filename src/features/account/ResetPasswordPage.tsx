import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AccountShell, Field, FormError, FormNotice, RequireAccounts, errorText, isEmail, siteUrl } from './form';

export default function ResetPasswordPage() {
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  return (
    <RequireAccounts title="Reset your password">
      {(auth) => {
        if (sent) {
          return (
            <AccountShell title="Reset your password">
              <FormNotice title="Check your inbox">
                <p>
                  If an account uses <strong className="text-ink">{email.trim()}</strong>, we've sent it a link to
                  choose a new password. The link works once.
                </p>
              </FormNotice>
              <Link to="/account/sign-in" className="btn mt-5">
                Back to sign in
              </Link>
            </AccountShell>
          );
        }

        const submit = async (event: FormEvent) => {
          event.preventDefault();
          if (!isEmail(email)) {
            setFieldError('Enter your email address, like name@example.com.');
            setError('Check the highlighted field.');
            return;
          }
          setFieldError(null);
          setError(null);
          setBusy(true);
          try {
            await auth.service.requestPasswordReset(email, siteUrl('/account/new-password'));
            setSent(true);
          } catch (e) {
            setError(errorText(e));
          } finally {
            setBusy(false);
          }
        };

        return (
          <AccountShell title="Reset your password" intro="Enter your account email and we'll send you a reset link.">
            <form noValidate onSubmit={submit} className="grid gap-4" aria-label="Reset your password">
              <FormError message={error} />
              <Field
                label="Email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                error={fieldError}
                required
              />
              <button type="submit" className="btn btn-primary justify-self-start" disabled={busy}>
                {busy ? 'Sending…' : 'Send reset link'}
              </button>
            </form>
            <p className="mt-6 text-sm">
              <Link to="/account/sign-in" className="underline underline-offset-2">
                Back to sign in
              </Link>
            </p>
          </AccountShell>
        );
      }}
    </RequireAccounts>
  );
}
