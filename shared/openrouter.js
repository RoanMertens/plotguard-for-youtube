function base64url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function createVerifier() {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

async function challengeFor(verifier) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(hash));
}

function openRouterAuthUrl(callbackUrl, challenge, state) {
  const url = new URL('https://openrouter.ai/auth');
  url.search = new URLSearchParams({
    callback_url: callbackUrl,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
    key_label: 'Spoiler Shield for YouTube',
  });
  return url.href;
}

function codeFromCallback(redirectedTo, state) {
  const params = new URL(redirectedTo).searchParams;
  if (params.get('state') !== state) throw new Error('The sign-in reply did not match this request');
  const code = params.get('code');
  if (!code) throw new Error('OpenRouter did not return a sign-in code');
  return code;
}

async function exchangeCode(code, verifier) {
  const response = await fetch('https://openrouter.ai/api/v1/auth/keys', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: 'S256' }),
    signal: AbortSignal.timeout(15000),
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok || !json.key) {
    throw new Error(`HTTP ${response.status}: ${json.error?.message ?? 'OpenRouter did not return a key'}`);
  }
  return json.key;
}

if (typeof module === 'object') {
  module.exports = { createVerifier, challengeFor, openRouterAuthUrl, codeFromCallback, exchangeCode };
}
