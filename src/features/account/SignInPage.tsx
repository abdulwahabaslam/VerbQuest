import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AccountShell, Field, FormError, RequireAccounts, errorText, isEmail } from './form';

export default function SignInPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <RequireAccounts title="Sign in">
      {(auth) => {
        if (auth.user) {
          return (
            <AccountShell title="You're signed in" intro={`Signed in as ${auth.user.email ?? 'your account'}.`}>
              <Link to="/dashboard" className="btn btn-primary">
                Go to the dashboard
              </Link>
            </AccountShell>
          );
        }

        const submit = async (event: FormEvent) => {
          event.preventDefault();
          const errors: typeof fieldErrors = {};
          if (!isEmail(email)) errors.email = 'Enter your email address, like name@example.com.';
          if (!password) errors.password = 'Enter your password.';
          setFieldErrors(errors);
          if (Object.keys(errors).length) {
            setError('Check the highlighted fields.');
            return;
          }
          setError(null);
          setBusy(true);
          try {
            await auth.service.signIn(email, password);
            navigate('/dashboard');
          } catch (e) {
            setError(errorText(e));
          } finally {
            setBusy(false);
          }
        };

        return (
          <AccountShell title="Sign in" intro="Sign in to keep your progress on all your devices.">
            <form noValidate onSubmit={submit} className="grid gap-4" aria-label="Sign in">
              <FormError message={error} />
              <Field
                label="Email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                error={fieldErrors.email}
                required
              />
              <Field
                label="Password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                error={fieldErrors.password}
                required
              />
              <button type="submit" className="btn btn-primary justify-self-start" disabled={busy}>
                {busy ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
            <p className="mt-6 text-sm">
              <Link to="/account/reset-password" className="underline underline-offset-2">
                Forgot your password?
              </Link>
            </p>
            <p className="mt-2 text-sm text-muted">
              New to VerbQuest?{' '}
              <Link to="/account/sign-up" className="text-ink underline underline-offset-2">
                Create an account
              </Link>
            </p>
          </AccountShell>
        );
      }}
    </RequireAccounts>
  );
}
