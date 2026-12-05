import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

// Load the real helper source without a bundler.
const source = ts.transpileModule(readFileSync(new URL('../src/lib/password-recovery.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText;
const { passwordRecoveryTarget } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const at = (pathname, search = '', hash = '') => passwordRecoveryTarget({ pathname, search, hash });

test('a reset link that lands on the home page goes to the reset page with its token', () => {
  assert.equal(at('/', '', '#access_token=a.b.c&expires_in=3600&refresh_token=r&token_type=bearer&type=recovery'),
    '/reset-password#access_token=a.b.c&expires_in=3600&refresh_token=r&token_type=bearer&type=recovery');
});

test('a reset link that lands on the login page also goes to the reset page', () => {
  assert.equal(at('/login', '', '#access_token=t&type=recovery'), '/reset-password#access_token=t&type=recovery');
});

test('a recovery marker in the query string is kept', () => {
  assert.equal(at('/', '?token_hash=h&type=recovery'), '/reset-password?token_hash=h&type=recovery');
});

test('nothing happens on the reset page itself', () => {
  assert.equal(at('/reset-password', '', '#access_token=t&type=recovery'), null);
});

test('signup confirmation and normal pages are left alone', () => {
  assert.equal(at('/', '', '#access_token=t&type=signup'), null);
  assert.equal(at('/auth/callback', '?code=abc'), null);
  assert.equal(at('/booking'), null);
});

test('only a real type=recovery parameter counts', () => {
  assert.equal(at('/', '?next=type%3Drecovery'), null);
  assert.equal(at('/', '', '#note=type=recovery'), null);
});
