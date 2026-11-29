// The API key lives in the extension origin's IndexedDB, not storage.local: content scripts
// run in YouTube's origin and can read storage.local, but can't open this database.
function openSecrets() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('spoiler-shield', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('secrets');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function secretRequest(mode, act) {
  const db = await openSecrets();
  return new Promise((resolve, reject) => {
    const request = act(db.transaction('secrets', mode).objectStore('secrets'));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).finally(() => db.close());
}

function getApiKey() {
  return secretRequest('readonly', (store) => store.get('apiKey')).then((key) => key ?? '');
}

async function setApiKey(key) {
  await secretRequest('readwrite', (store) => (key ? store.put(key, 'apiKey') : store.delete('apiKey')));
  await chrome.storage.local.set({ llmHasKey: Boolean(key), llmKeyChanged: Date.now() });
}
