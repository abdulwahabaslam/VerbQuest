import { after, afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dom } from './helpers/dom';
// tests/ is outside tsconfig.json, so tsx uses the classic JSX transform for this file.
import React from 'react';
void React;

import {
  AuthError,
  type AuthChange,
  type AuthService,
  type AuthUser,
  type SignUpRecord,
} from '../src/core/auth';
import type { Dataset } from '../src/core/types';
import { SupabaseAuthService, type SupabaseAuthLike } from '../src/data/supabase/SupabaseAuthService';
import { readSupabaseConfig } from '../src/data/supabase/client';
import { SupabaseProgressStore } from '../src/data/supabase/SupabaseProgressStore';
import { FakeSupabase } from './helpers/fakeSupabase';
import { CONTACT_EMAIL, CONTROLLER_NAME, POLICY_VERSION } from '../src/features/privacy/policy';
import { PERSONAL_DATA_FORMAT, buildPersonalDataExport } from '../src/core/account';

const { cleanup, fireEvent, render, screen, waitFor } = await import('@testing-library/react');
const { MemoryRouter } = await import('react-router-dom');
const { App } = await import('../src/app/App');
const { createRepositories } = await import('../src/data');
const { MemoryStore, createEmptyProgress, exportProgress, importProgress } = await import('../src/persistence');

after(() => dom.window.close());
afterEach(() => cleanup());

// ---------------------------------------------------------------------------
// SupabaseAuthService against a fake supabase.auth
// ---------------------------------------------------------------------------

type Listener = (event: string, session: { user: { id: string; email?: string | null } } | null) => void;

function fakeSupabaseAuth(overrides: Partial<SupabaseAuthLike> = {}) {
  const calls: { method: string; args: unknown[] }[] = [];
  let listener: Listener | null = null;
  let unsubscribed = false;
  const ok = <T,>(data: T) => Promise.resolve({ data, error: null });
  const auth: SupabaseAuthLike = {
    getSession: () => ok({ session: null }),
    onAuthStateChange(cb) {
      listener = cb;
      return { data: { subscription: { unsubscribe: () => (unsubscribed = true) } } };
    },
    signUp: (input) => (calls.push({ method: 'signUp', args: [input] }), ok({ user: { id: 'u1' }, session: null })),
    signInWithPassword: (input) => (
      calls.push({ method: 'signIn', args: [input] }), ok({ user: { id: 'u1', email: input.email }, session: null })
    ),
    signOut: () => Promise.resolve({ error: null }),
    resetPasswordForEmail: (email, options) => (calls.push({ method: 'reset', args: [email, options] }), ok({})),
    updateUser: (input) => (calls.push({ method: 'updateUser', args: [input] }), ok({ user: { id: 'u1' } })),
    ...overrides,
  };
  return { auth, calls, emit: (e: string, s: Parameters<Listener>[1]) => listener?.(e, s), isUnsubscribed: () => unsubscribed };
}

describe('SupabaseAuthService', () => {
  test('signUp sends the confirmation redirect and the consent record, and reports that confirmation is needed', async () => {
    const fake = fakeSupabaseAuth();
    const service = new SupabaseAuthService(fake.auth);
    const record: SignUpRecord = { policyVersion: '2026-12-04', policyAcceptedAt: '2026-12-04T10:00:00.000Z', ageConfirmed: true };
    const result = await service.signUp('  learner@example.com ', 'longpassword', record, 'https://app.test/');
    assert.deepEqual(result, { needsConfirmation: true });
    assert.deepEqual(fake.calls[0]?.args[0], {
      email: 'learner@example.com',
      password: 'longpassword',
      options: {
        emailRedirectTo: 'https://app.test/',
        data: { policy_version: '2026-12-04', policy_accepted_at: '2026-12-04T10:00:00.000Z', age_confirmed: true },
      },
    });
  });

  test('maps Supabase error codes to friendly AuthErrors', async () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ code: 'invalid_credentials', message: 'Invalid login credentials', status: 400 }, 'invalid-credentials'],
      [{ code: 'email_not_confirmed', message: 'Email not confirmed', status: 400 }, 'email-not-confirmed'],
      [{ code: 'over_request_rate_limit', message: 'x', status: 429 }, 'rate-limited'],
      [{ name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0 }, 'network'],
      [{ message: 'odd', status: 500 }, 'unknown'],
    ];
    for (const [error, code] of cases) {
      const service = new SupabaseAuthService(
        fakeSupabaseAuth({
          signInWithPassword: () => Promise.resolve({ data: { user: null, session: null }, error: error as never }),
        }).auth,
      );
      await assert.rejects(service.signIn('a@b.co', 'pw'), (e: unknown) => e instanceof AuthError && e.code === code);
    }
  });

  test('a thrown fetch error becomes a network AuthError', async () => {
    const service = new SupabaseAuthService(
      fakeSupabaseAuth({ resetPasswordForEmail: () => Promise.reject(new TypeError('Failed to fetch')) }).auth,
    );
    await assert.rejects(service.requestPasswordReset('a@b.co', 'https://x/'), (e: unknown) => e instanceof AuthError && e.code === 'network');
  });

  test('onChange reports sign-in, recovery and sign-out, ignores token refreshes, and unsubscribes', async () => {
    const fake = fakeSupabaseAuth();
    const service = new SupabaseAuthService(fake.auth);
    const seen: [AuthUser | null, AuthChange][] = [];
    const stop = service.onChange((user, change) => seen.push([user, change]));
    fake.emit('INITIAL_SESSION', null);
    fake.emit('SIGNED_IN', { user: { id: 'u1', email: 'a@b.co' } });
    fake.emit('TOKEN_REFRESHED', { user: { id: 'u1', email: 'a@b.co' } });
    fake.emit('PASSWORD_RECOVERY', { user: { id: 'u1', email: 'a@b.co' } });
    fake.emit('SIGNED_OUT', null);
    assert.deepEqual(seen, [
      [{ id: 'u1', email: 'a@b.co', createdAt: null, consent: null }, 'signed-in'],
      [{ id: 'u1', email: 'a@b.co', createdAt: null, consent: null }, 'recovery'],
      [null, 'signed-out'],
    ]);
    stop();
    assert.equal(fake.isUnsubscribed(), true);
  });

  test('reset and update password pass through to Supabase', async () => {
    const fake = fakeSupabaseAuth();
    const service = new SupabaseAuthService(fake.auth);
    await service.requestPasswordReset(' a@b.co ', 'https://app.test/account/new-password');
    await service.updatePassword('newpassword');
    assert.deepEqual(fake.calls.map((c) => [c.method, ...c.args]), [
      ['reset', 'a@b.co', { redirectTo: 'https://app.test/account/new-password' }],
      ['updateUser', { password: 'newpassword' }],
    ]);
  });
});

test('readSupabaseConfig needs both public values, and ignores anything else', () => {
  assert.equal(readSupabaseConfig({}), null);
  assert.equal(readSupabaseConfig({ VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_ANON_KEY: ' ' }), null);
  assert.deepEqual(readSupabaseConfig({ VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_ANON_KEY: 'anon' }), {
    url: 'https://x.supabase.co',
    anonKey: 'anon',
  });
});

// ---------------------------------------------------------------------------
// Account pages, with an in-memory AuthService
// ---------------------------------------------------------------------------

class FakeAuth implements AuthService {
  user: AuthUser | null = null;
  password = 'correct horse';
  calls: string[] = [];
  private listeners = new Set<(u: AuthUser | null, c: AuthChange) => void>();

  private emit(change: AuthChange) {
    for (const l of this.listeners) l(this.user, change);
  }
  async getUser() {
    return this.user;
  }
  onChange(listener: (u: AuthUser | null, c: AuthChange) => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  async signUp(email: string, _password: string, record: SignUpRecord, redirect: string) {
    this.calls.push(`signUp ${email} ${redirect}`);
    this.lastSignUpRecord = record;
    return { needsConfirmation: true };
  }
  async signIn(email: string, password: string) {
    this.calls.push(`signIn ${email}`);
    if (password !== this.password) throw new AuthError('invalid-credentials', 'That email and password don’t match an account.');
    this.user = { id: 'u1', email };
    this.emit('signed-in');
    return this.user;
  }
  async signOut() {
    this.user = null;
    this.emit('signed-out');
  }
  async requestPasswordReset(email: string, redirect: string) {
    this.calls.push(`reset ${email} ${redirect}`);
  }
  async updatePassword(password: string) {
    this.calls.push(`update ${password}`);
  }
  lastSignUpRecord: SignUpRecord | null = null;
  /** Runs as the server-side deletion (e.g. removes the cloud row in a fake Supabase). */
  onDelete: () => void = () => {};
  async verifyPassword(password: string) {
    this.calls.push('verifyPassword');
    if (password !== this.password) throw new AuthError('invalid-credentials', 'That email and password don’t match an account.');
  }
  async deleteAccount() {
    this.calls.push('deleteAccount');
    this.onDelete();
  }
}

const dataset: Dataset = JSON.parse(readFileSync(new URL('../src/data/sample/dataset.sample.json', import.meta.url), 'utf8'));

async function open(path: string, auth: AuthService | null, cloud?: FakeSupabase, store = new MemoryStore()) {
  const repositories = await createRepositories(
    { load: async () => dataset },
    store,
    cloud ? { store: new SupabaseProgressStore(cloud.client()), debounceMs: 0 } : undefined,
  );
  const services = {
    repositories,
    auth,
    sync: repositories.sync,
    exportProgress: () => exportProgress(repositories.progress),
    importProgress: async (json: string) => {
      await importProgress(repositories.progress, json);
    },
  };
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <App services={services} />
    </MemoryRouter>,
  );
  return { ...view, repositories };
}

const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, value: string) => fireEvent.change(input(label), { target: { value } });

describe('account pages', () => {
  test('without account settings the app stays local-only and says so', async () => {
    await open('/account/sign-in', null);
    await screen.findByText(/Accounts aren't available/);
    assert.equal(screen.queryByLabelText('Email'), null);
    cleanup();
    await open('/settings', null);
    await screen.findByRole('heading', { name: 'Settings' });
    assert.equal(screen.queryByRole('heading', { name: 'Account' }), null);
  });

  test('sign-in inputs are labelled and typed for password managers', async () => {
    await open('/account/sign-in', new FakeAuth());
    await screen.findByRole('heading', { name: 'Sign in' });
    assert.equal(input('Email').type, 'email');
    assert.equal(input('Email').autocomplete, 'email');
    assert.equal(input('Password').type, 'password');
    assert.equal(input('Password').autocomplete, 'current-password');
  });

  test('sign-in with empty fields announces the error, focuses it and marks the fields invalid', async () => {
    const auth = new FakeAuth();
    await open('/account/sign-in', auth);
    await screen.findByRole('heading', { name: 'Sign in' });
    fireEvent.submit(screen.getByRole('form', { name: 'Sign in' }));
    const alert = await screen.findByRole('alert');
    assert.match(alert.textContent ?? '', /Check the highlighted fields/);
    assert.equal(document.activeElement, alert);
    assert.equal(input('Email').getAttribute('aria-invalid'), 'true');
    const describedBy = input('Email').getAttribute('aria-describedby') ?? '';
    assert.match(document.getElementById(describedBy)?.textContent ?? '', /Enter your email address/);
    assert.deepEqual(auth.calls, []);
  });

  test('a wrong password shows the server message in an alert', async () => {
    await open('/account/sign-in', new FakeAuth());
    await screen.findByRole('heading', { name: 'Sign in' });
    type('Email', 'learner@example.com');
    type('Password', 'wrong');
    fireEvent.submit(screen.getByRole('form', { name: 'Sign in' }));
    const alert = await screen.findByRole('alert');
    assert.match(alert.textContent ?? '', /don.t match an account/);
  });

  test('a successful sign-in goes to the dashboard and Settings shows the account', async () => {
    const auth = new FakeAuth();
    await open('/account/sign-in', auth);
    await screen.findByRole('heading', { name: 'Sign in' });
    type('Email', 'learner@example.com');
    type('Password', auth.password);
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByRole('heading', { name: 'Your German verbs' });
    cleanup();
    await open('/settings', auth);
    const heading = await screen.findByRole('heading', { name: 'Account' });
    assert.match(heading.closest('section')?.textContent ?? '', /Signed in as learner@example.com/);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await screen.findByRole('link', { name: 'Create an account' });
    assert.equal(auth.user, null);
  });

  test('sign-up checks password length and match before calling the server', async () => {
    const auth = new FakeAuth();
    await open('/account/sign-up', auth);
    await screen.findByRole('heading', { name: 'Create an account' });
    type('Email', 'learner@example.com');
    type('Password', 'short');
    type('Repeat password', 'different');
    fireEvent.submit(screen.getByRole('form', { name: 'Create an account' }));
    await screen.findByRole('alert');
    assert.ok(screen.getByText('Use at least 8 characters.'));
    assert.ok(screen.getByText(/passwords don.t match/));
    assert.deepEqual(auth.calls, []);
  });

  test('sign-up asks the user to confirm their email', async () => {
    const auth = new FakeAuth();
    await open('/account/sign-up', auth);
    await screen.findByRole('heading', { name: 'Create an account' });
    type('Email', 'learner@example.com');
    type('Password', 'a good password');
    type('Repeat password', 'a good password');
    fireEvent.click(screen.getByLabelText('I am 16 or older.'));
    fireEvent.click(screen.getByLabelText(/I have read and accept the/));
    const before = Date.now();
    fireEvent.submit(screen.getByRole('form', { name: 'Create an account' }));
    const notice = await screen.findByRole('status');
    assert.match(notice.textContent ?? '', /Check your inbox/);
    assert.ok(document.activeElement === notice);
    assert.deepEqual(auth.calls, ['signUp learner@example.com http://localhost/dashboard']);
    assert.equal(auth.lastSignUpRecord?.policyVersion, POLICY_VERSION);
    assert.equal(auth.lastSignUpRecord?.ageConfirmed, true);
    assert.ok(Date.parse(auth.lastSignUpRecord?.policyAcceptedAt ?? '') >= before - 1000, 'acceptance time recorded');
  });

  test('sign-up requires accepting the privacy policy and confirming the minimum age', async () => {
    const auth = new FakeAuth();
    await open('/account/sign-up', auth);
    await screen.findByRole('heading', { name: 'Create an account' });
    type('Email', 'learner@example.com');
    type('Password', 'a good password');
    type('Repeat password', 'a good password');
    fireEvent.submit(screen.getByRole('form', { name: 'Create an account' }));
    await screen.findByRole('alert');
    assert.ok(screen.getByText('Accept the privacy policy to create an account.'));
    assert.ok(screen.getByText('Accounts are for people aged 16 or older.'));
    const age = screen.getByLabelText('I am 16 or older.');
    assert.equal(age.getAttribute('aria-invalid'), 'true');
    const policyLink = screen.getByRole('link', { name: /privacy policy/ });
    assert.equal(policyLink.getAttribute('href'), '/privacy');
    assert.deepEqual(auth.calls, []);
  });

  test('password reset sends a link back to the new-password page without revealing whether the account exists', async () => {
    const auth = new FakeAuth();
    await open('/account/reset-password', auth);
    await screen.findByRole('heading', { name: 'Reset your password' });
    type('Email', 'learner@example.com');
    fireEvent.submit(screen.getByRole('form', { name: 'Reset your password' }));
    const notice = await screen.findByRole('status');
    assert.match(notice.textContent ?? '', /If an account uses learner@example.com/);
    assert.deepEqual(auth.calls, ['reset learner@example.com http://localhost/account/new-password']);
  });

  test('the new-password page explains an expired link, and saves a new password when signed in', async () => {
    const auth = new FakeAuth();
    await open('/account/new-password', auth);
    await screen.findByText(/expired or was already used/);
    cleanup();

    auth.user = { id: 'u1', email: 'learner@example.com' };
    await open('/account/new-password', auth);
    await screen.findByLabelText('New password');
    type('New password', 'another password');
    type('Repeat new password', 'another password');
    fireEvent.submit(screen.getByRole('form', { name: 'Choose a new password' }));
    await screen.findByText('Password changed');
    await waitFor(() => assert.deepEqual(auth.calls, ['update another password']));
  });
});

const progressWithXp = (xp: number) => ({
  ...createEmptyProgress(['a1-basic-everyday']),
  xp,
  gameHistory: [
    {
      id: `g${xp}`,
      gameId: 'meaning-match' as const,
      topicId: null,
      playedAt: '2026-11-01T10:00:00.000Z',
      durationMs: 1000,
      answers: [],
      accuracy: 1,
      score: xp,
      xpEarned: xp,
    },
  ],
});

describe('cloud sync in the app', () => {
  test('asks before combining device and account progress, then applies the merge', async () => {
    const cloud = new FakeSupabase();
    cloud.sessionUser = 'u1';
    cloud.writeAsOtherDevice('u1', progressWithXp(90));
    const store = new MemoryStore();
    await store.set('progress', progressWithXp(25));
    const auth = new FakeAuth();
    auth.user = { id: 'u1', email: 'learner@example.com' };

    await open('/dashboard', auth, cloud, store);
    const heading = await screen.findByRole('heading', { name: 'Your account and this device have different progress' });
    await waitFor(() => assert.ok(document.activeElement === heading));
    assert.equal(cloud.cloudXp('u1'), 90, 'nothing uploaded before the learner answers');
    fireEvent.click(screen.getByRole('button', { name: 'Combine both' }));
    // Compare booleans: a failing assert on a DOM element makes node diff the whole tree, which takes seconds.
    await waitFor(() => assert.ok(!screen.queryByText('Your account and this device have different progress')));
    await waitFor(() => assert.equal(cloud.rows.get('u1')?.revision, 2));
    const merged = cloud.rows.get('u1')?.data as { gameHistory: { id: string }[] };
    assert.deepEqual(merged.gameHistory.map((g) => g.id).sort(), ['g25', 'g90']);
  });


  test('signing out uploads, then removes the progress from this device', async () => {
    const cloud = new FakeSupabase();
    cloud.sessionUser = 'u1';
    cloud.writeAsOtherDevice('u1', progressWithXp(40));
    const auth = new FakeAuth();
    auth.user = { id: 'u1', email: 'learner@example.com' };

    const { repositories } = await open('/settings', auth, cloud);
    await waitFor(async () => assert.equal((await repositories.progress.getProgress()).xp, 40));
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    await screen.findByRole('link', { name: 'Create an account' });
    await waitFor(async () => assert.equal((await repositories.progress.getProgress()).xp, 0));
    assert.equal(cloud.cloudXp('u1'), 40, 'the account keeps it');
  });
});

describe('privacy, data download and account deletion', () => {
  test('the privacy page names the controller, contact, minimum age and data location', async () => {
    await open('/privacy', null);
    await screen.findByRole('heading', { name: 'Privacy policy' });
    const text = document.body.textContent ?? '';
    assert.ok(text.includes(CONTROLLER_NAME));
    assert.ok(text.includes(`Version ${POLICY_VERSION}`));
    assert.match(text, /aged 16 or older/);
    assert.match(text, /Frankfurt, Germany/);
    const mail = screen.getAllByRole('link', { name: CONTACT_EMAIL })[0];
    assert.equal(mail?.getAttribute('href'), `mailto:${CONTACT_EMAIL}`);
  });

  test('every page has a footer link to the privacy policy, also without accounts', async () => {
    await open('/verbs', null);
    await screen.findByRole('heading', { name: /verbs/i });
    const link = screen.getAllByRole('link', { name: 'Privacy' }).find((a) => a.closest('footer'));
    assert.equal(link?.getAttribute('href'), '/privacy');
  });

  test('the page loads no analytics or third-party scripts', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const scripts = [...html.matchAll(/<script[^>]*>/g)].map((m) => m[0]);
    assert.deepEqual(scripts, ['<script type="module" src="/src/main.tsx">']);
    assert.doesNotMatch(html, /googletagmanager|analytics|gtag|plausible|segment|hotjar/i);
  });

  test('download my data contains the account record, consent and both progress copies', async () => {
    const cloud = new FakeSupabase();
    cloud.sessionUser = 'u1';
    cloud.writeAsOtherDevice('u1', progressWithXp(40));
    const auth = new FakeAuth();
    auth.user = {
      id: 'u1',
      email: 'learner@example.com',
      createdAt: '2026-12-01T09:00:00.000Z',
      consent: { policyVersion: POLICY_VERSION, policyAcceptedAt: '2026-12-01T09:00:00.000Z', ageConfirmed: true },
    };
    const blobs: Blob[] = [];
    const url = URL as unknown as { createObjectURL: unknown; revokeObjectURL: unknown };
    const original = { create: url.createObjectURL, revoke: url.revokeObjectURL };
    url.createObjectURL = (b: Blob) => (blobs.push(b), 'blob:test');
    url.revokeObjectURL = () => {};
    const click = dom.window.HTMLAnchorElement.prototype.click;
    dom.window.HTMLAnchorElement.prototype.click = () => {};
    try {
      const { repositories } = await open('/settings', auth, cloud);
      await waitFor(async () => assert.equal((await repositories.progress.getProgress()).xp, 40));
      fireEvent.click(await screen.findByRole('button', { name: 'Download my data' }));
      await screen.findByText('Your data has been downloaded.');
      const data = JSON.parse(await blobs[0]!.text());
      assert.equal(data.format, PERSONAL_DATA_FORMAT);
      assert.deepEqual(data.account, {
        id: 'u1',
        email: 'learner@example.com',
        createdAt: '2026-12-01T09:00:00.000Z',
        privacyPolicyVersion: POLICY_VERSION,
        privacyPolicyAcceptedAt: '2026-12-01T09:00:00.000Z',
        confirmedMinimumAge: true,
      });
      assert.equal(data.progressInAccount.data.xp, 40);
      assert.equal(data.progressOnThisDevice.xp, 40);
    } finally {
      url.createObjectURL = original.create;
      url.revokeObjectURL = original.revoke;
      dom.window.HTMLAnchorElement.prototype.click = click;
    }
  });

  test('deleting the account asks for the password, calls the server step, then clears the device', async () => {
    const cloud = new FakeSupabase();
    cloud.sessionUser = 'u1';
    cloud.writeAsOtherDevice('u1', progressWithXp(40));
    const auth = new FakeAuth();
    auth.user = { id: 'u1', email: 'learner@example.com' };
    auth.onDelete = () => cloud.rows.delete('u1');

    const { repositories } = await open('/settings', auth, cloud);
    await waitFor(async () => assert.equal((await repositories.progress.getProgress()).xp, 40));
    const toggle = await screen.findByRole('button', { name: 'Delete account…' });
    assert.equal(toggle.getAttribute('aria-expanded'), 'false');
    fireEvent.click(toggle);
    assert.equal(toggle.getAttribute('aria-expanded'), 'true');

    type('Your password', 'wrong');
    fireEvent.submit(screen.getByRole('form', { name: 'Delete account' }));
    const alert = await screen.findByRole('alert');
    assert.match(alert.textContent ?? '', /don.t match/);
    assert.ok(!auth.calls.includes('deleteAccount'), 'nothing deleted with a wrong password');

    type('Your password', auth.password);
    fireEvent.submit(screen.getByRole('form', { name: 'Delete account' }));
    await screen.findByText('Your account and its progress have been deleted.');
    assert.equal(cloud.rows.has('u1'), false);
    assert.equal((await repositories.progress.getProgress()).xp, 0);
    assert.equal(auth.user, null);
  });

  test('the not-synced indicator appears offline, and "Try now" clears it once back online', async () => {
    const cloud = new FakeSupabase();
    cloud.sessionUser = 'u1';
    cloud.offline = true;
    const auth = new FakeAuth();
    auth.user = { id: 'u1', email: 'learner@example.com' };
    await open('/verbs', auth, cloud);
    await screen.findByText(/Not synced: you.re offline/);
    cloud.offline = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try now' }));
    await waitFor(() => assert.ok(!screen.queryByText(/Not synced/)));
    assert.ok(cloud.rows.has('u1'));
  });

  test('buildPersonalDataExport leaves out what it does not know instead of guessing', () => {
    const data = buildPersonalDataExport({ id: 'u1', email: null }, createEmptyProgress([]), null, new Date('2026-12-04T10:00:00Z'));
    assert.equal(data.exportedAt, '2026-12-04T10:00:00.000Z');
    assert.deepEqual(data.account, {
      id: 'u1',
      email: null,
      createdAt: null,
      privacyPolicyVersion: null,
      privacyPolicyAcceptedAt: null,
      confirmedMinimumAge: null,
    });
    assert.equal(data.progressInAccount, null);
  });
});

describe('SupabaseAuthService account data and deletion', () => {
  const session = (extra: Record<string, unknown> = {}) => ({
    user: { id: 'u1', email: 'a@b.co', created_at: '2026-12-01T09:00:00Z', user_metadata: { policy_version: '2026-12-04', policy_accepted_at: '2026-12-01T09:00:00Z', age_confirmed: true } },
    access_token: 'user-jwt',
    ...extra,
  });

  test('reads the consent record and creation date from the account', async () => {
    const service = new SupabaseAuthService(fakeSupabaseAuth({ getSession: () => Promise.resolve({ data: { session: session() }, error: null }) }).auth);
    assert.deepEqual(await service.getUser(), {
      id: 'u1',
      email: 'a@b.co',
      createdAt: '2026-12-01T09:00:00Z',
      consent: { policyVersion: '2026-12-04', policyAcceptedAt: '2026-12-01T09:00:00Z', ageConfirmed: true },
    });
  });

  test('deleteAccount posts the user\u2019s own token to the server step, never a server key', async () => {
    const requests: { url: string; init: RequestInit }[] = [];
    const fetchStub = (async (url: string, init: RequestInit) => {
      requests.push({ url, init });
      return new Response('{"deleted":true}', { status: 200 });
    }) as unknown as typeof fetch;
    const service = new SupabaseAuthService(
      fakeSupabaseAuth({ getSession: () => Promise.resolve({ data: { session: session() }, error: null }) }).auth,
      { fetch: fetchStub },
    );
    await service.deleteAccount();
    assert.equal(requests.length, 1);
    assert.equal(requests[0]!.url, '/api/delete-account');
    assert.equal(requests[0]!.init.method, 'POST');
    assert.deepEqual(requests[0]!.init.headers, { Authorization: 'Bearer user-jwt' });
  });

  test('deleteAccount reports an expired session, a network failure and a server failure', async () => {
    const make = (respond: () => Promise<Response>, s: unknown = session()) =>
      new SupabaseAuthService(fakeSupabaseAuth({ getSession: () => Promise.resolve({ data: { session: s as never }, error: null }) }).auth, {
        fetch: respond as unknown as typeof fetch,
      });
    const code = (c: string) => (e: unknown) => e instanceof AuthError && e.code === c;
    await assert.rejects(make(async () => new Response('', { status: 401 })).deleteAccount(), code('session-expired'));
    await assert.rejects(make(() => Promise.reject(new TypeError('Failed to fetch'))).deleteAccount(), code('network'));
    await assert.rejects(make(async () => new Response('', { status: 500 })).deleteAccount(), code('unknown'));
    await assert.rejects(make(async () => new Response(''), null).deleteAccount(), code('session-expired'));
  });

  test('verifyPassword re-checks the password for the signed-in email', async () => {
    const fake = fakeSupabaseAuth({ getSession: () => Promise.resolve({ data: { session: session() }, error: null }) });
    await new SupabaseAuthService(fake.auth).verifyPassword('pw');
    assert.deepEqual(fake.calls[0], { method: 'signIn', args: [{ email: 'a@b.co', password: 'pw' }] });
  });
});
