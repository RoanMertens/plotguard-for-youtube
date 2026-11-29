const form = document.getElementById('add-keyword');
const input = document.getElementById('keyword');
const list = document.getElementById('keyword-list');
const empty = document.getElementById('no-keywords');

const LLM_DEFAULTS = defaultsFor('llmEnabled', 'llmProvider', 'llmHasKey', 'llmBaseUrl', 'llmModel', 'llmFast');

const PERIODS = [
  ['forever', 'Forever'],
  ['7', '7 days'],
  ['30', '30 days'],
  ['90', '90 days'],
  ['180', '180 days'],
  ['date', 'Until a date'],
];

async function loadKeywords() {
  const { keywords } = await chrome.storage.local.get(defaultsFor('keywords'));
  return keywords;
}

async function saveKeywords(keywords) {
  await chrome.storage.local.set({ keywords });
  render(keywords);
}

async function updateKeyword(term, changes) {
  const keywords = (await loadKeywords())
    .map((keyword) => (keyword.term === term ? { ...keyword, ...changes } : keyword));
  await saveKeywords(keywords);
}

function labelled(labelText, control) {
  const label = document.createElement('label');
  label.htmlFor = control.id;
  label.textContent = labelText;
  return [label, control];
}

function textField(id, value, placeholder, onChange) {
  const control = document.createElement('input');
  control.id = id;
  control.value = value;
  control.placeholder = placeholder;
  control.autocomplete = 'off';
  control.addEventListener('change', () => onChange(control.value));
  return control;
}

function protection(keyword, index) {
  const { term, period = 'forever', until = '', expires = null } = keyword;
  const select = document.createElement('select');
  select.id = `period-${index}`;
  select.append(...PERIODS.map(([value, text]) => new Option(text, value, false, value === period)));
  select.addEventListener('change', () => updateKeyword(term, {
    period: select.value,
    expires: select.value === 'date' && !until ? null : expiryFor(select.value, Date.now(), until),
  }));

  const date = document.createElement('input');
  date.type = 'date';
  date.id = `until-${index}`;
  date.value = until;
  date.addEventListener('change', () => updateKeyword(term, {
    until: date.value,
    expires: date.value ? expiryFor('date', Date.now(), date.value) : null,
  }));

  const status = document.createElement('p');
  status.className = 'status';
  const expired = expires != null && Date.now() >= expires;
  if (expired) {
    status.textContent = 'Expired: no longer protecting. ';
    const renew = document.createElement('button');
    renew.type = 'button';
    renew.textContent = period === 'date' ? 'Pick a new date' : 'Renew';
    renew.setAttribute('aria-label', `Renew ${term}`);
    renew.addEventListener('click', () => {
      if (period === 'date') date.focus();
      else updateKeyword(term, { expires: expiryFor(period, Date.now()) }).then(() => {
        document.getElementById(select.id)?.focus();
      });
    });
    status.append(renew);
  } else if (expires != null) {
    status.textContent = `Protected until ${new Date(expires - 1).toLocaleDateString()}.`;
  }

  return {
    expired,
    controls: [
      ...labelled(`Protect ${term} for`, select),
      ...(period === 'date' ? labelled(`Protect ${term} until`, date) : []),
      status,
    ],
  };
}

const MODES = [
  ['all', 'Everything that matches (instant)'],
  ['spoilers', 'Only spoilers (the LLM decides, slower)'],
];
let llmReady = false;

function filterMode(keyword, index) {
  const { term, mode = 'all' } = keyword;
  const select = document.createElement('select');
  select.id = `mode-${index}`;
  select.append(...MODES.map(([value, text]) => new Option(text, value, false, value === mode)));
  select.addEventListener('change', () => updateKeyword(term, { mode: select.value }));
  const status = document.createElement('p');
  status.className = 'status';
  status.hidden = mode !== 'spoilers';
  status.textContent = llmReady
    ? 'Matching videos stay hidden until the LLM answers, which takes a few seconds each with a local model.'
    : 'Needs the LLM check below. Until it is set up, everything that matches is hidden.';
  return [...labelled(`What to hide for ${term}`, select), status];
}

const commaList = (value) => value.split(',').map((name) => name.trim()).filter(Boolean);

function render(keywords) {
  const focusedId = document.activeElement?.id;
  list.replaceChildren(...keywords.map((keyword, index) => {
    const { term, aliases = [], linked = [], note = '' } = keyword;
    const item = document.createElement('li');
    const heading = document.createElement('div');
    heading.className = 'keyword';
    const name = document.createElement('strong');
    name.textContent = term;
    const remove = document.createElement('button');
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', `Remove ${term}`);
    remove.addEventListener('click', async () => {
      await saveKeywords((await loadKeywords()).filter((other) => other.term !== term));
      input.focus();
    });
    heading.append(name, remove);
    const { expired, controls } = protection(keyword, index);
    item.classList.toggle('expired', expired);
    item.append(
      heading,
      ...labelled(`Aliases for ${term} (comma-separated)`, textField(
        `aliases-${index}`, aliases.join(', '), 'gta vi, grand theft auto 6',
        (value) => updateKeyword(term, { aliases: commaList(value) }),
      )),
      ...labelled(`Linked names for ${term}: count only when two appear together (comma-separated)`, textField(
        `linked-${index}`, linked.join(', '), 'lucia, jason, gta',
        (value) => updateKeyword(term, { linked: commaList(value) }),
      )),
      ...labelled(`Progress note for ${term} (optional)`, textField(`note-${index}`, note, 'up to S2E4',
        (value) => updateKeyword(term, { note: value.trim() }))),
      ...filterMode(keyword, index),
      ...controls,
    );
    return item;
  }));
  empty.hidden = keywords.length > 0;
  if (focusedId) document.getElementById(focusedId)?.focus();
}

async function generateAliases(term) {
  const stored = await chrome.storage.local.get(LLM_DEFAULTS);
  if (!llmActive(stored)) return;
  const settings = llmSettingsFrom(stored, await getApiKey());
  const status = document.getElementById('keyword-status');
  status.textContent = `Finding aliases for "${term}"…`;
  try {
    const { system, user } = aliasPrompt(term);
    const { aliases, linked } = parseAliases(await askModel(settings, system, user), term);
    const keyword = (await loadKeywords()).find((candidate) => candidate.term === term);
    if (!keyword || keyword.aliases?.length || keyword.linked?.length) return;
    await updateKeyword(term, { aliases, linked });
    status.textContent = `Added ${aliases.length} aliases and ${linked.length} linked names for "${term}". Check them: broad aliases catch unrelated videos.`;
  } catch (error) {
    status.textContent = `Couldn't generate aliases for "${term}": ${error.message}`;
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const term = input.value.trim();
  const keywords = await loadKeywords();
  if (term && !keywords.some((keyword) => keyword.term.toLowerCase() === term.toLowerCase())) {
    await saveKeywords([...keywords, { term, aliases: [], linked: [], note: '', period: 'forever', expires: null }]);
    generateAliases(term);
  }
  input.value = '';
  input.focus();
});

document.getElementById('export-keywords').addEventListener('click', async () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([backupText(await loadKeywords())], { type: 'application/json' }));
  link.download = `spoiler-shield-keywords-${new Date().toLocaleDateString('en-CA')}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
});

const importFile = document.getElementById('import-file');
document.getElementById('import-keywords').addEventListener('click', () => importFile.click());
importFile.addEventListener('change', async () => {
  const status = document.getElementById('keyword-status');
  const [file] = importFile.files;
  importFile.value = '';
  if (!file) return;
  try {
    const { keywords, added, skipped } = importKeywords(await loadKeywords(), await file.text());
    await saveKeywords(keywords);
    status.textContent = `Imported ${added} ${added === 1 ? 'keyword' : 'keywords'}${skipped ? `; skipped ${skipped} already here or unreadable` : ''}.`;
  } catch (error) {
    status.textContent = `Couldn't import: ${error.message}.`;
  }
});

const LLM_READY_KEYS = ['llmEnabled', 'llmProvider', 'llmHasKey', 'llmBaseUrl', 'llmModel'];

async function refreshKeywords() {
  llmReady = llmActive(await chrome.storage.local.get(LLM_DEFAULTS));
  render(await loadKeywords());
}

chrome.storage.onChanged.addListener((changes) => {
  if (LLM_READY_KEYS.some((name) => changes[name])) refreshKeywords();
});
refreshKeywords();

const SETTING_DEFAULTS = defaultsFor(
  'shortsSkip', 'feedBlur', 'feedRemove', 'titleMode', 'hoverPeek', 'watchGate', 'watchHideTime', 'searchHide', 'llmDailyLimit', 'llmFast',
);

chrome.storage.local.get(SETTING_DEFAULTS).then((settings) => {
  for (const control of document.querySelectorAll('[data-setting]')) {
    const key = control.dataset.setting;
    if (control.type === 'checkbox') control.checked = settings[key];
    else control.value = settings[key];
    const value = () => {
      if (control.type === 'checkbox') return control.checked;
      if (control.type === 'number') return Math.max(1, Number(control.value) || 1);
      return control.value;
    };
    control.addEventListener('change', () => chrome.storage.local.set({ [key]: value() }));
  }
});

const llmControls = {
  enabled: document.getElementById('llm-enabled'),
  provider: document.getElementById('llm-provider'),
  key: document.getElementById('llm-key'),
  baseUrl: document.getElementById('llm-base-url'),
  model: document.getElementById('llm-model'),
  models: document.getElementById('llm-models'),
  status: document.getElementById('llm-status'),
  warning: document.getElementById('llm-warning'),
  ollamaNote: document.getElementById('llm-ollama-note'),
};
llmControls.provider.append(...PROVIDERS
  .filter(({ style }) => style !== 'builtin' || typeof LanguageModel !== 'undefined')
  .map(({ id, name }) => new Option(name, id)));

const BUILTIN_STATUS = {
  available: 'The on-device model is ready.',
  downloadable: 'The on-device model will download (a few GB) when you click Test connection.',
  downloading: 'The on-device model is downloading.',
  unavailable: "Chrome's on-device model isn't available here. It needs Chrome 138 or later with the model enabled, 22 GB free disk, and 16 GB RAM or a GPU with more than 4 GB.",
};

function llmSettings() {
  return {
    provider: llmControls.provider.value,
    apiKey: llmControls.key.value.trim(),
    baseUrl: llmControls.baseUrl.value.trim(),
    model: llmControls.model.value.trim(),
  };
}

function renderLlm() {
  const provider = providerById(llmControls.provider.value);
  document.getElementById('openrouter-account').hidden = provider.id !== 'openrouter';
  const builtin = provider.style === 'builtin';
  for (const element of document.querySelectorAll('.network-only')) element.hidden = builtin;
  if (builtin) {
    builtinAvailability().then((state) => {
      llmControls.status.textContent = BUILTIN_STATUS[state] ?? `On-device model: ${state}.`;
    });
  }
  llmControls.model.placeholder = provider.modelHint;
  llmControls.ollamaNote.hidden = provider.id !== 'ollama';
  document.getElementById('llm-fast-field').hidden = !['ollama', 'custom'].includes(provider.id);
  llmControls.warning.hidden = !(llmControls.enabled.checked && provider.needsKey && !llmControls.key.value.trim());
}

function saveLlm() {
  const { provider, baseUrl, model } = llmSettings();
  renderLlm();
  return chrome.storage.local.set({
    llmEnabled: llmControls.enabled.checked, llmProvider: provider, llmBaseUrl: baseUrl, llmModel: model,
  });
}

// Firefox also asks consent to send website content (the matched videos) to the provider. Chrome
// rejects the data_collection field, so it's added only where the browser knows it.
let asksDataConsent = false;
chrome.permissions.getAll().then((granted) => { asksDataConsent = 'data_collection' in granted; });

// Firefox only grants a permission request made before the click handler awaits anything.
function requestHost() {
  const wanted = { origins: [hostPattern(llmControls.baseUrl.value.trim())] };
  if (asksDataConsent) wanted.data_collection = ['websiteContent'];
  try {
    return chrome.permissions.request(wanted);
  } catch {
    return Promise.resolve(false);
  }
}

async function withHost(action) {
  const granted = providerById(llmControls.provider.value).style === 'builtin' || await requestHost();
  if (!granted) {
    llmControls.status.textContent = 'The extension needs permission to reach this provider. Click again and allow it.';
    return;
  }
  await saveLlm();
  await setApiKey(llmControls.key.value.trim());
  try {
    await action();
  } catch (error) {
    llmControls.status.textContent = `Failed: ${error.message}`;
  }
}

llmControls.provider.addEventListener('change', () => {
  llmControls.baseUrl.value = providerById(llmControls.provider.value).baseUrl;
  llmControls.key.value = '';
  setApiKey('');
  llmControls.model.value = '';
  llmControls.models.replaceChildren();
  llmControls.status.textContent = '';
  saveLlm();
});

llmControls.enabled.addEventListener('change', async () => {
  if (llmControls.enabled.checked && llmControls.baseUrl.value.trim() && !(await requestHost())) {
    llmControls.enabled.checked = false;
    llmControls.status.textContent = 'The LLM stays off: it needs permission to reach the provider (and in Firefox, consent to send the matching videos to it). Tick it again to be asked again.';
  }
  saveLlm();
});

for (const control of [llmControls.key, llmControls.baseUrl, llmControls.model]) {
  control.addEventListener('change', saveLlm);
  control.addEventListener('input', renderLlm);
}
llmControls.key.addEventListener('change', () => setApiKey(llmControls.key.value.trim()));

document.getElementById('llm-load-models').addEventListener('click', () => withHost(async () => {
  llmControls.status.textContent = 'Loading models…';
  const ids = parseModelIds(await llmFetch(modelsRequest(llmSettings()), timeoutFor(llmControls.provider.value)));
  llmControls.models.replaceChildren(...ids.map((id) => new Option(id, id)));
  llmControls.status.textContent = `${ids.length} models loaded. Pick one in the Model field.`;
}));

document.getElementById('llm-test').addEventListener('click', () => withHost(async () => {
  const settings = llmSettings();
  if (!settings.model && providerById(settings.provider).style !== 'builtin') {
    llmControls.status.textContent = 'Choose a model first.';
    return;
  }
  llmControls.status.textContent = 'Testing…';
  const text = (await askModel(settings, 'Reply with the single word OK.', 'Connection test')).trim();
  llmControls.status.textContent = `Connected. ${settings.model || 'The model'} replied: "${text.slice(0, 60)}"`;
}));

chrome.storage.local.get(LLM_DEFAULTS).then(async (llm) => {
  llmControls.enabled.checked = llm.llmEnabled;
  llmControls.provider.value = llm.llmProvider;
  llmControls.key.value = await getApiKey();
  llmControls.baseUrl.value = llm.llmBaseUrl;
  llmControls.model.value = llm.llmModel;
  renderLlm();
});

let pkce;
async function preparePkce() {
  const verifier = createVerifier();
  pkce = { verifier, state: createVerifier(), challenge: await challengeFor(verifier) };
}
preparePkce();

// Firefox only honours permission and sign-in windows opened before the click handler awaits.
document.getElementById('openrouter-sign-in').addEventListener('click', async () => {
  const { verifier, state, challenge } = pkce;
  const permission = chrome.permissions.request({ origins: ['https://openrouter.ai/*'] }).catch(() => false);
  const signIn = chrome.identity.launchWebAuthFlow({
    url: openRouterAuthUrl(chrome.identity.getRedirectURL(), challenge, state),
    interactive: true,
  });
  preparePkce();
  try {
    const redirectedTo = await signIn;
    if (!await permission) throw new Error('the extension needs permission to reach openrouter.ai');
    const key = await exchangeCode(codeFromCallback(redirectedTo, state), verifier);
    llmControls.key.value = key;
    await setApiKey(key);
    renderLlm();
    llmControls.status.textContent = 'Signed in with OpenRouter. Pick a model with Load models.';
  } catch (error) {
    llmControls.status.textContent = `Sign-in didn't complete: ${error.message}`;
  }
});

document.getElementById('openrouter-sign-out').addEventListener('click', async () => {
  llmControls.key.value = '';
  await setApiKey('');
  renderLlm();
  llmControls.status.textContent = 'Signed out here. The key keeps working until you delete it at openrouter.ai/settings/keys.';
});
