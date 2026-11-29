const PROVIDERS = [
  { id: 'anthropic', name: 'Claude (Anthropic)', style: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', modelHint: 'claude-haiku-5-5', needsKey: true },
  { id: 'openai', name: 'OpenAI', style: 'openai', baseUrl: 'https://api.openai.com/v1', modelHint: '', needsKey: true },
  { id: 'xai', name: 'xAI (Grok)', style: 'openai', baseUrl: 'https://api.x.ai/v1', modelHint: '', needsKey: true },
  { id: 'gemini', name: 'Google Gemini', style: 'openai', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', modelHint: '', needsKey: true },
  { id: 'mistral', name: 'Mistral', style: 'openai', baseUrl: 'https://api.mistral.ai/v1', modelHint: '', needsKey: true },
  { id: 'groq', name: 'Groq', style: 'openai', baseUrl: 'https://api.groq.com/openai/v1', modelHint: '', needsKey: true },
  { id: 'openrouter', name: 'OpenRouter', style: 'openai', baseUrl: 'https://openrouter.ai/api/v1', modelHint: '', needsKey: true },
  { id: 'ollama', name: 'Ollama (local)', style: 'openai', baseUrl: 'http://localhost:11434/v1', modelHint: '', needsKey: false },
  { id: 'custom', name: 'Custom (OpenAI-compatible)', style: 'openai', baseUrl: '', modelHint: '', needsKey: false },
  { id: 'builtin', name: 'Chrome built-in AI (on device, no key)', style: 'builtin', baseUrl: '', modelHint: '', needsKey: false },
];

const BUILTIN_OPTIONS = {
  expectedInputs: [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

function providerById(id) {
  return PROVIDERS.find((provider) => provider.id === id) ?? PROVIDERS[0];
}

function endpoint(baseUrl, path) {
  return `${baseUrl.replace(/\/+$/, '')}/${path}`;
}

function headersFor({ provider, apiKey }) {
  if (providerById(provider).style === 'anthropic') {
    return {
      'x-api-key': apiKey,
      'anthropic-version': '2026-10-21',
      'anthropic-dangerous-direct-browser-access': 'true',
    };
  }
  return apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
}

function modelsRequest(settings) {
  return { url: endpoint(settings.baseUrl, 'models'), init: { headers: headersFor(settings) } };
}

// Only Anthropic requires max_tokens. OpenAI-compatible providers disagree on max_tokens vs
// max_completion_tokens and on temperature, so neither is sent to them. reasoning_effort only goes
// to servers the user runs (opt-in): hosted APIs can reject fields their model doesn't support.
function chatRequest(settings, system, user) {
  const anthropic = providerById(settings.provider).style === 'anthropic';
  const body = anthropic
    ? { model: settings.model, max_tokens: 2000, system, messages: [{ role: 'user', content: user }] }
    : { model: settings.model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] };
  if (settings.fast && ['ollama', 'custom'].includes(settings.provider)) body.reasoning_effort = 'none';
  return {
    url: endpoint(settings.baseUrl, anthropic ? 'messages' : 'chat/completions'),
    init: {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headersFor(settings) },
      body: JSON.stringify(body),
    },
  };
}

function parseModelIds(json) {
  return (json.data ?? []).map((model) => model.id).sort();
}

function chatText(style, json) {
  if (style === 'anthropic') {
    return json.content.filter((block) => block.type === 'text').map((block) => block.text).join('');
  }
  return json.choices[0].message.content;
}

function hostPattern(baseUrl) {
  const url = new URL(baseUrl);
  return `${url.protocol}//${url.hostname}/*`;
}

function llmActive(settings) {
  if (providerById(settings.llmProvider).style === 'builtin') return settings.llmEnabled;
  return Boolean(settings.llmEnabled && settings.llmBaseUrl && settings.llmModel
    && (settings.llmHasKey || !providerById(settings.llmProvider).needsKey));
}

// Firefox 140+ asks the user's consent to send website content anywhere; Chrome has no such
// permission, so there's nothing to ask.
function websiteContentAllowed(granted) {
  return !('data_collection' in granted) || granted.data_collection.includes('websiteContent');
}

function timeoutFor(provider) {
  return ['ollama', 'custom', 'builtin'].includes(provider) ? 60000 : 15000;
}

function builtinAvailability() {
  if (typeof LanguageModel === 'undefined') return Promise.resolve('unavailable');
  return LanguageModel.availability(BUILTIN_OPTIONS).catch(() => 'unavailable');
}

async function askModel(settings, system, user) {
  const { style } = providerById(settings.provider);
  const timeout = timeoutFor(settings.provider);
  if (style !== 'builtin') return chatText(style, await llmFetch(chatRequest(settings, system, user), timeout));
  if (typeof LanguageModel === 'undefined') throw new Error("This browser has no built-in AI");
  const signal = AbortSignal.timeout(timeout);
  const base = builtinBase(system);
  let session;
  try {
    session = await (await base).clone({ signal });
  } catch (error) {
    dropBuiltinBase(system, base);
    throw error;
  }
  try {
    return await session.prompt(user, { signal });
  } finally {
    session.destroy();
  }
}

// Creating a session reads the system prompt in from scratch; a clone starts with it already
// read, so each keyword's prompt is read once and every check of that keyword clones it.
const builtinBases = new Map();
const BUILTIN_BASES_KEPT = 4;

function builtinBase(system) {
  if (builtinBases.has(system)) {
    const base = builtinBases.get(system);
    builtinBases.delete(system);
    builtinBases.set(system, base);
    return base;
  }
  const base = LanguageModel.create({ ...BUILTIN_OPTIONS, initialPrompts: [{ role: 'system', content: system }] });
  builtinBases.set(system, base);
  if (builtinBases.size > BUILTIN_BASES_KEPT) {
    const [oldest] = builtinBases.keys();
    dropBuiltinBase(oldest, builtinBases.get(oldest));
  }
  return base;
}

function dropBuiltinBase(system, base) {
  if (builtinBases.get(system) === base) builtinBases.delete(system);
  base.then((session) => session.destroy(), () => {});
}

function today() {
  return new Date().toLocaleDateString('en-CA');
}

function llmSettingsFrom(stored, apiKey) {
  return {
    provider: stored.llmProvider, apiKey, baseUrl: stored.llmBaseUrl, model: stored.llmModel, fast: stored.llmFast,
  };
}

function useCall(usage, today, limit) {
  const count = usage.day === today ? usage.count : 0;
  if (count >= limit) return { allowed: false, usage };
  return { allowed: true, usage: { day: today, count: count + 1 } };
}

async function llmFetch({ url, init }, timeout = 15000) {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeout) });
  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  if (response.status === 403 && new URL(url).port === '11434') {
    throw new Error('HTTP 403: Ollama refused the extension. Start it with OLLAMA_ORIGINS="chrome-extension://*,moz-extension://*"');
  }
  if (!response.ok) {
    const message = json?.error?.message ?? json?.error ?? text.slice(0, 200);
    throw new Error(`HTTP ${response.status}: ${typeof message === 'string' ? message : JSON.stringify(message)}`);
  }
  if (!json) throw new Error('The reply was not JSON');
  return json;
}

if (typeof module === 'object') {
  module.exports = {
    PROVIDERS, providerById, modelsRequest, chatRequest, parseModelIds, chatText, hostPattern, llmFetch, useCall,
    timeoutFor, askModel, builtinAvailability, llmActive, today, llmSettingsFrom, websiteContentAllowed,
  };
}
