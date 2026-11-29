const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

function fakeStorage(data) {
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  const pick = (keys) => {
    if (keys === null) return { ...data };
    if (typeof keys === 'string') keys = [keys];
    if (Array.isArray(keys)) return Object.fromEntries(keys.filter((key) => key in data).map((key) => [key, data[key]]));
    return Object.fromEntries(Object.entries(keys).map(([key, fallback]) => [key, key in data ? data[key] : fallback]));
  };
  return {
    data,
    get: async (keys) => { await tick(); return structuredClone(pick(keys)); },
    set: async (items) => { await tick(); Object.assign(data, structuredClone(items)); },
    remove: async (keys) => { await tick(); for (const key of [keys].flat()) delete data[key]; },
  };
}

let listener;
globalThis.chrome = {
  storage: { local: fakeStorage({}) },
  runtime: { onMessage: { addListener: (fn) => { listener = fn; } }, getPlatformInfo: async () => ({}) },
  permissions: { getAll: async () => ({ origins: [], permissions: [] }) },
};
Object.assign(globalThis, require('../shared/settings.js'), require('../shared/match.js'), require('../shared/llm.js'), require('../shared/verdict.js'), {
  getApiKey: async () => 'sk-test',
  setApiKey: async () => {},
});
require('../background.js');

const send = (message) => new Promise((resolve) => listener(message, {}, resolve));
const llmOn = {
  llmEnabled: true, llmProvider: 'anthropic', llmHasKey: true, llmBaseUrl: 'https://api.anthropic.com/v1', llmModel: 'claude-haiku-5-5',
};
const clear = { related: true, keyword: 'gta 6', spoiler: false, title_spoils: false, confidence: 0.9, reason: 'trailer' };
const replyWith = (t, text, status = 200) => t.mock.method(globalThis, 'fetch', async () => new Response(
  status === 200 ? JSON.stringify({ content: [{ type: 'text', text }] }) : text, { status },
));
let video = 0;
const judge = () => send({ type: 'judge', videoId: `video${++video}`, term: 'gta 6', data: { title: 'GTA 6 trailer reaction' }, urgent: true });

beforeEach(() => {
  chrome.storage.local = fakeStorage({ ...llmOn, keywords: [{ term: 'gta 6', mode: 'spoilers' }] });
});

test('a keyword that hides every match never asks the LLM', async (t) => {
  const fetch = replyWith(t, JSON.stringify(clear));
  chrome.storage.local.data.keywords = [{ term: 'gta 6', mode: 'all' }];
  assert.deepEqual(await judge(), { act: true, by: 'keyword' });
  assert.equal(fetch.mock.callCount(), 0);
});

test('a confident not-spoiler verdict lets the video through, and is asked once per video', async (t) => {
  const fetch = replyWith(t, JSON.stringify(clear));
  const message = { type: 'judge', videoId: 'cached', term: 'gta 6', data: { title: 'GTA 6 trailer reaction' }, urgent: false };
  assert.deepEqual(await send(message), { act: false, by: 'llm', verdict: clear });
  assert.deepEqual(await send(message), { act: false, by: 'llm', verdict: clear });
  assert.equal(fetch.mock.callCount(), 1);
});

test('an LLM error or an unreadable reply hides the video', async (t) => {
  replyWith(t, '{"error": {"message": "overloaded"}}', 529);
  assert.deepEqual(await judge(), { act: true, by: 'error', error: 'HTTP 529: overloaded' });
  replyWith(t, 'I would rather not say');
  assert.deepEqual(await judge(), { act: true, by: 'error', error: 'The LLM reply had no JSON' });
});

test('past the daily limit the video is hidden without asking', async (t) => {
  const fetch = replyWith(t, JSON.stringify(clear));
  chrome.storage.local.data.llmDailyLimit = 1;
  assert.equal((await judge()).act, false);
  assert.deepEqual(await judge(), { act: true, by: 'limit' });
  assert.equal(fetch.mock.callCount(), 1);
});

test('checks started at the same time still stop at the daily limit', async (t) => {
  const fetch = replyWith(t, JSON.stringify(clear));
  chrome.storage.local.data.llmDailyLimit = 3;
  const results = await Promise.all(Array.from({ length: 9 }, judge));
  assert.equal(fetch.mock.callCount(), 3);
  assert.equal(results.filter((result) => result.by === 'limit').length, 6);
});

test('in Firefox, matched videos only go to the LLM with consent to share website content', async (t) => {
  const fetch = replyWith(t, JSON.stringify(clear));
  t.mock.method(chrome.permissions, 'getAll', async () => ({ origins: [], permissions: [], data_collection: [] }));
  assert.deepEqual(await judge(), { act: true, by: 'keyword' });
  assert.equal(fetch.mock.callCount(), 0);
  t.mock.method(chrome.permissions, 'getAll', async () => ({ origins: [], permissions: [], data_collection: ['websiteContent'] }));
  assert.equal((await judge()).act, false);
  assert.equal(fetch.mock.callCount(), 1);
});

test('counts sent at the same time from different tabs all add up', async () => {
  chrome.storage.local.data.shortsSkipped = 5;
  await Promise.all([
    send({ type: 'count', name: 'shortsSkipped', by: 1 }),
    send({ type: 'count', name: 'shortsSkipped', by: 1 }),
    send({ type: 'count', name: 'videosBlurred', by: 3 }),
    send({ type: 'count', name: 'videosBlurred', by: 2 }),
    send({ type: 'count', name: 'llmApiKey', by: 1 }),
  ]);
  assert.equal(chrome.storage.local.data.shortsSkipped, 7);
  assert.equal(chrome.storage.local.data.videosBlurred, 5);
  assert.equal('llmApiKey' in chrome.storage.local.data, false);
});
