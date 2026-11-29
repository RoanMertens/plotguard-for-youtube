if (typeof importScripts === 'function') {
  importScripts('shared/settings.js', 'shared/match.js', 'shared/llm.js', 'shared/verdict.js', 'shared/secrets.js');
}

const LLM_SETTINGS = defaultsFor(
  'llmEnabled', 'llmProvider', 'llmHasKey', 'llmBaseUrl', 'llmModel', 'llmDailyLimit', 'llmFast', 'keywords',
);
const LIMIT_REACHED = 'LLM daily limit reached';
const MAX_RUNNING = 3;
const memoryCache = new Map();
const inFlight = new Map();
const queue = [];
let running = 0;

// Firefox ends an idle event page after 30 s even while an LLM request is still out, so the
// verdict would be lost. Any extension API call counts as activity there.
let keepAlive;

function runNext() {
  if (!keepAlive && (running || queue.length)) keepAlive = setInterval(() => chrome.runtime.getPlatformInfo(), 20000);
  if (keepAlive && !running && !queue.length) keepAlive = clearInterval(keepAlive);
  while (running < MAX_RUNNING && queue.length) {
    const job = queue.shift();
    running++;
    job.run().finally(() => {
      running--;
      runNext();
    });
  }
}

function enqueue(run, urgent) {
  return new Promise((resolve, reject) => {
    const job = { run: () => run().then(resolve, reject) };
    if (urgent) queue.unshift(job);
    else queue.push(job);
    runNext();
  });
}

let usingCall = Promise.resolve();

// Three checks start at once, and overlapping read-check-writes would all see the same count.
function takeCall(limit) {
  const step = usingCall.then(async () => {
    const { llmUsage } = await chrome.storage.local.get(defaultsFor('llmUsage'));
    const { allowed, usage } = useCall(llmUsage, today(), limit);
    if (!allowed) throw new Error(LIMIT_REACHED);
    await chrome.storage.local.set({ llmUsage: usage });
  });
  usingCall = step.catch(() => {});
  return step;
}

async function askLlm(settings, keyword, data) {
  const llm = llmSettingsFrom(settings, await getApiKey());
  await takeCall(Number(settings.llmDailyLimit));
  const { system, user } = buildPrompt(keyword, data);
  return parseVerdict(await askModel(llm, system, user));
}

async function cachedVerdict(key) {
  if (memoryCache.has(key)) return memoryCache.get(key);
  const stored = (await chrome.storage.local.get(VERDICT_PREFIX + key))[VERDICT_PREFIX + key];
  if (stored) memoryCache.set(key, stored.verdict);
  return stored?.verdict;
}

// Firefox 140+ asks the user's consent to send website content anywhere; Chrome has no such
// permission. Without it, only keywords are used.
async function maySendWebsiteContent() {
  const granted = await chrome.permissions.getAll();
  return !('data_collection' in granted) || granted.data_collection.includes('websiteContent');
}

async function judge({ videoId, term, data, urgent }) {
  const settings = await chrome.storage.local.get(LLM_SETTINGS);
  const keyword = settings.keywords.find((candidate) => candidate.term === term) ?? { term };
  if (keyword.mode !== 'spoilers' || !llmActive(settings) || !(await maySendWebsiteContent())) return { act: true, by: 'keyword' };
  const fields = [data.title, data.description, ...(data.tags ?? []), data.channel].filter(Boolean);
  if (hasStrongSpoilerWord(fields)) return { act: true, by: 'spoiler word' };

  const llm = { provider: settings.llmProvider, model: settings.llmModel, fast: settings.llmFast };
  const key = cacheKey(videoId, keyword, llm);
  const cached = await cachedVerdict(key);
  if (cached) return { act: !clearsVideo(cached, keyword), by: 'llm', verdict: cached };

  if (!inFlight.has(key)) {
    inFlight.set(key, enqueue(() => askLlm(settings, keyword, data), urgent).then(async (verdict) => {
      memoryCache.set(key, verdict);
      await chrome.storage.local.set({ [VERDICT_PREFIX + key]: { verdict, at: Date.now() } });
      return verdict;
    }).finally(() => inFlight.delete(key)));
  }
  try {
    const verdict = await inFlight.get(key);
    return { act: !clearsVideo(verdict, keyword), by: 'llm', verdict };
  } catch (error) {
    if (error.message === LIMIT_REACHED) return { act: true, by: 'limit' };
    return { act: true, by: 'error', error: error.message };
  }
}

chrome.storage.local.get(null).then((stored) => chrome.storage.local.remove(staleVerdicts(stored, Date.now(), 2000)));

chrome.storage.local.get('llmApiKey').then(async ({ llmApiKey }) => {
  if (!llmApiKey) return;
  await setApiKey(llmApiKey);
  await chrome.storage.local.remove('llmApiKey');
});

const COUNTERS = ['shortsSkipped', 'videosBlurred'];
let counting = Promise.resolve();

// Tabs count at the same time, and two read-add-writes that overlap lose one of the counts.
function addToCount(name, by) {
  counting = counting.then(async () => {
    const { [name]: count = 0 } = await chrome.storage.local.get(name);
    await chrome.storage.local.set({ [name]: count + by });
  }).catch(() => {});
  return counting;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'count') {
    if (COUNTERS.includes(message.name)) addToCount(message.name, message.by).then(() => sendResponse());
    else sendResponse();
    return true;
  }
  if (message?.type !== 'judge') return false;
  judge(message).then(sendResponse, (error) => sendResponse({ act: true, by: 'error', error: error.message }));
  return true;
});
