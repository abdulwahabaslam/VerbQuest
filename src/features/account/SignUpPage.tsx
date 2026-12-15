import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { MIN_PASSWORD_LENGTH } from '../../core/auth';
import { MINIMUM_ACCOUNT_AGE, POLICY_VERSION } from '../privacy/policy';
import { AccountShell, CheckboxField, Field, FormError, FormNotice, RequireAccounts, errorText, isEmail, siteUrl } from './form';

type Errors = { email?: string; password?: string; confirm?: string; policy?: string; age?: string };

export default function SignUpPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [acceptedPolicy, setAcceptedPolicy] = useState(false);
  const [confirmedAge, setConfirmedAge] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  return (
    <RequireAccounts title="Create an account">
      {(auth) => {
        if (sentTo) {
          return (
            <AccountShell title="Create an account">
              <FormNotice title="Check your inbox">
                <p>
                  We sent a confirmation link to <strong className="text-ink">{sentTo}</strong>. Open it to finish
                  creating your account, then sign in.
                </p>
                <p className="mt-2 text-sm">No email after a few minutes? Check your spam folder.</p>
              </FormNotice>
              <Link to="/account/sign-in" className="btn btn-primary mt-5">
                Go to sign in
              </Link>
            </AccountShell>
          );
        }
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
          const errors: Errors = {};
          if (!isEmail(email)) errors.email = 'Enter your email address, like name@example.com.';
          if (password.length < MIN_PASSWORD_LENGTH)
            errors.password = `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
          if (confirm !== password) errors.confirm = 'The passwords don’t match.';
          if (!acceptedPolicy) errors.policy = 'Accept the privacy policy to create an account.';
          if (!confirmedAge) errors.age = `Accounts are for people aged ${MINIMUM_ACCOUNT_AGE} or older.`;
          setFieldErrors(errors);
          if (Object.keys(errors).length) {
            setError('Check the highlighted fields.');
            return;
          }
          setError(null);
          setBusy(true);
          try {
            const result = await auth.service.signUp(
              email,
              password,
              { policyVersion: POLICY_VERSION, policyAcceptedAt: new Date().toISOString(), ageConfirmed: true },
              siteUrl('/dashboard'),
            );
            if (result.needsConfirmation) setSentTo(email.trim());
          } catch (e) {
            setError(errorText(e));
          } finally {
            setBusy(false);
          }
        };

        return (
          <AccountShell
            title="Create an account"
            intro="An account keeps your progress safe and lets you continue on another device."
          >
            <form noValidate onSubmit={submit} className="grid gap-4" aria-label="Create an account">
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
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
                error={fieldErrors.password}
                required
              />
              <Field
                label="Repeat password"
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                error={fieldErrors.confirm}
                required
              />
              <CheckboxField checked={confirmedAge} onChange={setConfirmedAge} error={fieldErrors.age}>
                I am {MINIMUM_ACCOUNT_AGE} or older.
              </CheckboxField>
              <CheckboxField checked={acceptedPolicy} onChange={setAcceptedPolicy} error={fieldErrors.policy}>
                I have read and accept the{' '}
                <Link to="/privacy" target="_blank" rel="noopener" className="underline underline-offset-2">
                  privacy policy (opens in a new tab)
                </Link>
                .
              </CheckboxField>
              <button type="submit" className="btn btn-primary justify-self-start" disabled={busy}>
                {busy ? 'Creating account…' : 'Create account'}
              </button>
            </form>
            <p className="mt-6 text-sm text-muted">
              Already have an account?{' '}
              <Link to="/account/sign-in" className="text-ink underline underline-offset-2">
                Sign in
              </Link>
            </p>
          </AccountShell>
        );
      }}
    </RequireAccounts>
  );
}
