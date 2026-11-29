const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createVerifier, challengeFor, openRouterAuthUrl, codeFromCallback } = require('../shared/openrouter.js');

test('the S256 challenge matches the RFC 7636 example', async () => {
  assert.equal(await challengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
});

test('verifiers are long, URL-safe and random', () => {
  const a = createVerifier();
  assert.match(a, /^[A-Za-z0-9_-]{43,128}$/);
  assert.notEqual(a, createVerifier());
});

test('the auth URL carries the callback, S256 challenge, state and a key label', () => {
  const url = new URL(openRouterAuthUrl('https://abc.chromiumapp.org/', 'CHALLENGE', 'STATE'));
  assert.equal(url.origin + url.pathname, 'https://openrouter.ai/auth');
  assert.equal(url.searchParams.get('callback_url'), 'https://abc.chromiumapp.org/');
  assert.equal(url.searchParams.get('code_challenge'), 'CHALLENGE');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('state'), 'STATE');
  assert.ok(url.searchParams.get('key_label'));
});

test('the callback must carry our state and a code', () => {
  assert.equal(codeFromCallback('https://abc.chromiumapp.org/?code=XYZ&state=S1', 'S1'), 'XYZ');
  assert.throws(() => codeFromCallback('https://abc.chromiumapp.org/?code=XYZ&state=OTHER', 'S1'), /match/);
  assert.throws(() => codeFromCallback('https://abc.chromiumapp.org/?state=S1', 'S1'), /code/);
});
