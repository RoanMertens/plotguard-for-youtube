const { test } = require('node:test');
const assert = require('node:assert/strict');
const { modelsRequest, chatRequest, parseModelIds, chatText, hostPattern, llmFetch, useCall, timeoutFor, askModel, llmActive, websiteContentAllowed } = require('../shared/llm.js');

const claude = { provider: 'anthropic', baseUrl: 'https://api.anthropic.com/v1/', apiKey: 'sk-test', model: 'claude-haiku-5-5' };
const ollama = { provider: 'ollama', baseUrl: 'http://localhost:11434/v1', apiKey: '', model: 'llama3' };

test('Anthropic requests use its own headers and path', () => {
  const { url, init } = chatRequest(claude, 'be a filter', 'video data');
  assert.equal(url, 'https://api.anthropic.com/v1/messages');
  assert.equal(init.headers['x-api-key'], 'sk-test');
  assert.equal(init.headers['anthropic-version'], '2026-10-21');
  assert.equal(init.headers['anthropic-dangerous-direct-browser-access'], 'true');
  const body = JSON.parse(init.body);
  assert.equal(body.model, 'claude-haiku-5-5');
  assert.equal(body.system, 'be a filter');
  assert.deepEqual(body.messages, [{ role: 'user', content: 'video data' }]);
  assert.ok(body.max_tokens > 0);
  assert.equal('temperature' in body, false);
  assert.equal(modelsRequest(claude).url, 'https://api.anthropic.com/v1/models');
});

test('OpenAI-compatible requests send a bearer key only when there is one', () => {
  const openai = { provider: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: 'sk-o', model: 'gpt-x' };
  const { url, init } = chatRequest(openai, 'sys', 'usr');
  assert.equal(url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(init.headers.Authorization, 'Bearer sk-o');
  const body = JSON.parse(init.body);
  assert.deepEqual(body.messages, [{ role: 'system', content: 'sys' }, { role: 'user', content: 'usr' }]);
  assert.equal('max_tokens' in body || 'temperature' in body, false);
  assert.equal('Authorization' in chatRequest(ollama, 's', 'u').init.headers, false);
  assert.equal(modelsRequest(ollama).url, 'http://localhost:11434/v1/models');
});

test('model lists and replies are read from either style', () => {
  assert.deepEqual(parseModelIds({ data: [{ id: 'b' }, { id: 'a' }] }), ['a', 'b']);
  assert.equal(chatText('anthropic', { content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: '{"ok":1}' }] }), '{"ok":1}');
  assert.equal(chatText('openai', { choices: [{ message: { content: 'OK' } }] }), 'OK');
});

test('host permission patterns drop the port and path', () => {
  assert.equal(hostPattern('http://localhost:11434/v1'), 'http://localhost/*');
  assert.equal(hostPattern('https://openrouter.ai/api/v1'), 'https://openrouter.ai/*');
});

test('a 403 from Ollama explains the OLLAMA_ORIGINS fix', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('', { status: 403 });
  try {
    await assert.rejects(llmFetch(modelsRequest({ provider: 'ollama', baseUrl: 'http://localhost:11434/v1', apiKey: '' })), /OLLAMA_ORIGINS/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('an HTTP error or a reply that is not JSON is an error, with the provider message', async (t) => {
  const reply = (body, status) => t.mock.method(globalThis, 'fetch', async () => new Response(body, { status }));
  const request = modelsRequest(claude);
  reply('{"error": {"message": "invalid x-api-key"}}', 401);
  await assert.rejects(llmFetch(request), { message: 'HTTP 401: invalid x-api-key' });
  reply('{"error": "model not found"}', 404);
  await assert.rejects(llmFetch(request), { message: 'HTTP 404: model not found' });
  reply('<html>Bad gateway</html>', 502);
  await assert.rejects(llmFetch(request), { message: 'HTTP 502: <html>Bad gateway</html>' });
  reply('<html>a login page</html>', 200);
  await assert.rejects(llmFetch(request), { message: 'The reply was not JSON' });
  reply('{"data": []}', 200);
  assert.deepEqual(await llmFetch(request), { data: [] });
});

test('the daily call limit counts calls and starts again on a new day', () => {
  let usage = {};
  for (let i = 0; i < 3; i++) {
    const result = useCall(usage, '2026-11-27', 3);
    assert.equal(result.allowed, true);
    usage = result.usage;
  }
  assert.deepEqual(usage, { day: '2026-11-27', count: 3 });
  assert.equal(useCall(usage, '2026-11-27', 3).allowed, false);
  assert.deepEqual(useCall(usage, '2026-11-27', 3).usage, usage);
  assert.deepEqual(useCall(usage, '2026-11-28', 3), { allowed: true, usage: { day: '2026-11-28', count: 1 } });
});

test('local providers get a longer timeout than hosted ones', () => {
  assert.equal(timeoutFor('anthropic'), 15000);
  assert.equal(timeoutFor('openrouter'), 15000);
  assert.equal(timeoutFor('ollama'), 60000);
  assert.equal(timeoutFor('custom'), 60000);
  assert.equal(timeoutFor('builtin'), 60000);
});

function fakeLanguageModel(calls, { failClone = false } = {}) {
  let made = 0;
  return {
    create: async (options) => {
      const base = `base${++made}`;
      calls.push(['create', options.initialPrompts, Boolean(options.expectedOutputs)]);
      return {
        clone: async ({ signal }) => {
          calls.push(['clone', base, signal instanceof AbortSignal]);
          if (failClone) throw new Error('session lost');
          return {
            prompt: async (text, { signal }) => { calls.push(['prompt', text, signal instanceof AbortSignal]); return '{"spoiler": false}'; },
            destroy: () => calls.push(['destroy clone']),
          };
        },
        destroy: () => calls.push(['destroy', base]),
      };
    },
  };
}

test('the on-device model gets the system prompt and the user text, in a clone it cleans up', async () => {
  const calls = [];
  globalThis.LanguageModel = fakeLanguageModel(calls);
  try {
    const reply = await askModel({ provider: 'builtin' }, 'be a filter', 'video data');
    assert.equal(reply, '{"spoiler": false}');
    assert.deepEqual(calls, [
      ['create', [{ role: 'system', content: 'be a filter' }], true],
      ['clone', 'base1', true],
      ['prompt', 'video data', true],
      ['destroy clone'],
    ]);
  } finally {
    delete globalThis.LanguageModel;
  }
});

test('the on-device session for a system prompt is made once and cloned for each check', async () => {
  const calls = [];
  globalThis.LanguageModel = fakeLanguageModel(calls);
  try {
    await askModel({ provider: 'builtin' }, 'filter for reuse', 'first video');
    await askModel({ provider: 'builtin' }, 'filter for reuse', 'second video');
    await askModel({ provider: 'builtin' }, 'another keyword', 'third video');
    assert.deepEqual(calls.filter(([name]) => name === 'create').map(([, prompts]) => prompts[0].content), ['filter for reuse', 'another keyword']);
    assert.deepEqual(calls.filter(([name]) => name === 'clone').map(([, base]) => base), ['base1', 'base1', 'base2']);
  } finally {
    delete globalThis.LanguageModel;
  }
});

test('a broken on-device session is dropped, so the next check makes a new one', async () => {
  const calls = [];
  globalThis.LanguageModel = fakeLanguageModel(calls, { failClone: true });
  try {
    await assert.rejects(askModel({ provider: 'builtin' }, 'filter that breaks', 'video'), /session lost/);
    await assert.rejects(askModel({ provider: 'builtin' }, 'filter that breaks', 'video'), /session lost/);
    assert.equal(calls.filter(([name]) => name === 'create').length, 2);
    assert.ok(calls.some((call) => call[0] === 'destroy' && call[1] === 'base1'));
  } finally {
    delete globalThis.LanguageModel;
  }
});

test('only the last few on-device sessions are kept', async () => {
  const calls = [];
  globalThis.LanguageModel = fakeLanguageModel(calls);
  try {
    for (const n of [1, 2, 3, 4, 5]) await askModel({ provider: 'builtin' }, `kept filter ${n}`, 'video');
    await askModel({ provider: 'builtin' }, 'kept filter 1', 'video');
    assert.equal(calls.filter(([name]) => name === 'create').length, 6);
    assert.ok(calls.some((call) => call[0] === 'destroy' && call[1] === 'base1'));
  } finally {
    delete globalThis.LanguageModel;
  }
});

test('the LLM counts as set up only with what its provider needs', () => {
  const ollama = { llmEnabled: true, llmProvider: 'ollama', llmBaseUrl: 'http://localhost:11434/v1', llmModel: 'qwen3:8b', llmHasKey: false };
  assert.ok(llmActive(ollama));
  assert.ok(!llmActive({ ...ollama, llmEnabled: false }));
  assert.ok(!llmActive({ ...ollama, llmModel: '' }));
  const anthropic = { ...ollama, llmProvider: 'anthropic', llmModel: 'claude-haiku-5-5' };
  assert.ok(!llmActive(anthropic));
  assert.ok(llmActive({ ...anthropic, llmHasKey: true }));
  assert.ok(llmActive({ llmEnabled: true, llmProvider: 'builtin', llmBaseUrl: '', llmModel: '', llmHasKey: false }));
});

test('fast checks ask local and custom servers to skip thinking, and nobody else', () => {
  const body = (settings) => JSON.parse(chatRequest(settings, 'sys', 'user').init.body);
  const ollama = { provider: 'ollama', baseUrl: 'http://localhost:11434/v1', model: 'qwen3:8b', apiKey: '' };
  assert.equal(body({ ...ollama, fast: true }).reasoning_effort, 'none');
  assert.equal(body({ ...ollama, provider: 'custom', fast: true }).reasoning_effort, 'none');
  assert.equal(body(ollama).reasoning_effort, undefined);
  assert.equal(body({ ...ollama, provider: 'openai', fast: true }).reasoning_effort, undefined);
  assert.equal(body({ ...claude, fast: true }).reasoning_effort, undefined);
});

test('website content may be sent unless the browser asks consent for it and it was not given', () => {
  assert.equal(websiteContentAllowed({ origins: [], permissions: ['storage'] }), true);
  assert.equal(websiteContentAllowed({ origins: [], permissions: [], data_collection: [] }), false);
  assert.equal(websiteContentAllowed({ origins: [], permissions: [], data_collection: ['websiteContent'] }), true);
});
