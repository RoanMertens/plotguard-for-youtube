const enabled = document.getElementById('enabled');
const shortsSkipped = document.getElementById('shorts-skipped');
const videosBlurred = document.getElementById('videos-blurred');
const expired = document.getElementById('expired');
const expiredCount = document.getElementById('expired-count');

function render(settings) {
  if ('enabled' in settings) enabled.checked = settings.enabled;
  if ('shortsSkipped' in settings) shortsSkipped.value = settings.shortsSkipped;
  if ('videosBlurred' in settings) videosBlurred.value = settings.videosBlurred;
  if ('keywords' in settings) {
    const list = settings.keywords ?? [];
    const count = list.length - activeKeywords(list, Date.now()).length;
    expiredCount.value = `${count} ${count === 1 ? 'keyword' : 'keywords'} expired.`;
    expired.hidden = count === 0;
  }
}

chrome.storage.local.get(defaultsFor('enabled', 'shortsSkipped', 'videosBlurred', 'keywords')).then(render);

const LLM_STATUS = defaultsFor('llmEnabled', 'llmProvider', 'llmHasKey', 'llmUsage', 'llmDailyLimit');

chrome.storage.local.get(LLM_STATUS).then((llm) => {
  const keyMissing = providerById(llm.llmProvider).needsKey && !llm.llmHasKey;
  document.getElementById('llm-warning').hidden = !(llm.llmEnabled && keyMissing);
  document.getElementById('llm-limit').hidden = !llm.llmEnabled || useCall(llm.llmUsage, today(), llm.llmDailyLimit).allowed;
  chrome.permissions.getAll().then((granted) => {
    document.getElementById('llm-consent').hidden = !llm.llmEnabled || websiteContentAllowed(granted);
  });
});

chrome.storage.onChanged.addListener((changes) => {
  render(Object.fromEntries(Object.entries(changes).map(([key, { newValue }]) => [key, newValue])));
});

enabled.addEventListener('change', () => chrome.storage.local.set({ enabled: enabled.checked }));

for (const link of document.querySelectorAll('.settings')) {
  link.addEventListener('click', (event) => {
    event.preventDefault();
    chrome.runtime.openOptionsPage();
    window.close();
  });
}
