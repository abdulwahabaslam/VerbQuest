import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { handleDeleteAccount, type AccountAdmin } from '../api/delete-account';

/** A fake Supabase admin: one valid token per user, and a record of what was deleted. */
function fakeAdmin(options: { tokens?: Record<string, string>; failOn?: 'token' | 'progress' | 'user' } = {}) {
  const tokens = options.tokens ?? { 'token-alice': 'alice' };
  const deleted: string[] = [];
  const admin: AccountAdmin = {
    async userFromToken(token) {
      if (options.failOn === 'token') throw new Error('token check failed (503)');
      return tokens[token] ?? null;
    },
    async deleteProgress(userId) {
      if (options.failOn === 'progress') throw new Error('progress delete failed');
      deleted.push(`progress:${userId}`);
    },
    async deleteUser(userId) {
      if (options.failOn === 'user') throw new Error('user delete failed');
      deleted.push(`user:${userId}`);
    },
  };
  return { admin, deleted };
}

const post = (headers: Record<string, string> = {}) =>
  new Request('https://verbquest.test/api/delete-account', { method: 'POST', headers });

describe('POST /api/delete-account', () => {
  test('deletes the caller’s progress row and then their account', async () => {
    const { admin, deleted } = fakeAdmin();
    const res = await handleDeleteAccount(post({ Authorization: 'Bearer token-alice' }), admin);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { deleted: true });
    assert.deepEqual(deleted, ['progress:alice', 'user:alice']);
    assert.equal(res.headers.get('cache-control'), 'no-store');
  });

  test('only ever deletes the user the token belongs to', async () => {
    const { admin, deleted } = fakeAdmin({ tokens: { 'token-alice': 'alice', 'token-bob': 'bob' } });
    await handleDeleteAccount(post({ Authorization: 'Bearer token-bob' }), admin);
    assert.deepEqual(deleted, ['progress:bob', 'user:bob']);
  });

  test('refuses requests without a valid token', async () => {
    const { admin, deleted } = fakeAdmin();
    for (const headers of [{}, { Authorization: 'token-alice' }, { Authorization: 'Bearer ' }, { Authorization: 'Bearer forged' }]) {
      const res = await handleDeleteAccount(post(headers), admin);
      assert.equal(res.status, 401, JSON.stringify(headers));
    }
    assert.deepEqual(deleted, []);
  });

  test('only accepts POST', async () => {
    const { admin, deleted } = fakeAdmin();
    const res = await handleDeleteAccount(
      new Request('https://verbquest.test/api/delete-account', { method: 'GET', headers: { Authorization: 'Bearer token-alice' } }),
      admin,
    );
    assert.equal(res.status, 405);
    assert.equal(res.headers.get('allow'), 'POST');
    assert.deepEqual(deleted, []);
  });

  test('fails closed when the server key is not configured', async () => {
    const res = await handleDeleteAccount(post({ Authorization: 'Bearer token-alice' }), null);
    assert.equal(res.status, 500);
    assert.deepEqual(await res.json(), { error: 'not-configured' });
  });

  test('reports a failure when Supabase can’t check the token or delete', async () => {
    const tokenDown = fakeAdmin({ failOn: 'token' });
    assert.equal((await handleDeleteAccount(post({ Authorization: 'Bearer token-alice' }), tokenDown.admin)).status, 502);
    assert.deepEqual(tokenDown.deleted, []);

    const userFails = fakeAdmin({ failOn: 'user' });
    const res = await handleDeleteAccount(post({ Authorization: 'Bearer token-alice' }), userFails.admin);
    assert.equal(res.status, 500);
    assert.deepEqual(await res.json(), { error: 'delete-failed' });
  });

  test('sends no CORS headers, so other websites cannot call it from a browser', async () => {
    const { admin } = fakeAdmin();
    const res = await handleDeleteAccount(post({ Authorization: 'Bearer token-alice', Origin: 'https://evil.example' }), admin);
    assert.equal(res.headers.get('access-control-allow-origin'), null);
  });
});
