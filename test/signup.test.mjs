import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { initialWorkspace, supabaseRepository } from '../public/workspace.mjs';

function inMemoryStorage() {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key) };
}

function installStorage(t, key) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: inMemoryStorage() });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else delete globalThis[key];
  });
}

test('email signup confirms across tabs and begins with an empty, private workspace', async t => {
  installStorage(t, 'localStorage');
  installStorage(t, 'sessionStorage');
  const config = { url: 'https://safebiz.example.test', key: 'sb_publishable_fixture' };
  const initial = initialWorkspace({ version: 'fixture' });
  const session = { access_token: 'test-access', refresh_token: 'test-refresh', expires_at: Date.now() / 1000 + 3600,
    user: { id: 'new-account' } };
  let challenge;
  let saved;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.pathname === '/auth/v1/signup') {
      assert.equal(url.searchParams.get('redirect_to'), 'http://localhost/?confirm=signup');
      const payload = JSON.parse(options.body);
      assert.equal(payload.email, 'sample@example.test');
      assert.equal(payload.code_challenge_method, 's256');
      challenge = payload.code_challenge;
      return Response.json(session.user);
    }
    if (url.pathname === '/auth/v1/token') {
      assert.equal(url.searchParams.get('grant_type'), 'pkce');
      const { auth_code, code_verifier } = JSON.parse(options.body);
      assert.equal(auth_code, 'confirmation-code');
      assert.equal(createHash('sha256').update(code_verifier).digest('base64url'), challenge);
      return Response.json(session);
    }
    assert.equal(options.headers.Authorization, 'Bearer test-access');
    if (options.method === 'POST') {
      const body = JSON.parse(options.body);
      assert.equal(body.owner_id, 'new-account');
      assert.equal(body.app_id, 'safebiz');
      saved = { state: body.state, revision: 0 };
    }
    return Response.json(saved ? [saved] : []);
  });

  const signup = supabaseRepository(config, initial);
  assert.equal(await signup.signUp('sample@example.test', 'Test-password!', 'http://localhost/?confirm=signup'), false);
  assert.equal(signup.user, null);
  globalThis.sessionStorage = inMemoryStorage();
  const confirm = supabaseRepository(config, initial);
  await confirm.confirmSignUp('confirmation-code');
  const { state } = await confirm.load();
  assert.deepEqual(state.stores, []);
  assert.deepEqual(state.records, {});
  assert.deepEqual(state.configuration, initial.configuration);
  assert.ok(initial.stores.length > 0);
  await assert.rejects(confirm.confirmSignUp('confirmation-code'), /로그인/);

  saved.state.stores.push({ id: 'existing', name: '기존 매장' });
  assert.deepEqual((await confirm.load()).state.stores, [{ id: 'existing', name: '기존 매장' }]);
});
