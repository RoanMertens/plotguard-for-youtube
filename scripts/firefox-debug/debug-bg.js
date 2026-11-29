chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'ssFetchKey') {
    // nosemgrep: react-insecure-request -- loopback-only test server; the key never leaves this machine
    fetch('http://127.0.0.1:8799/key').then((r) => r.text()).then(setApiKey).then(() => sendResponse(true), (e) => sendResponse(e.message));
    return true;
  }
  if (message?.type === 'ssVerdicts') {
    Promise.all([chrome.storage.local.get(null), getApiKey()]).then(([stored, key]) => sendResponse({
      hasKey: Boolean(key),
      verdicts: Object.entries(stored).filter(([name]) => name.startsWith('verdict:')).map(([, entry]) => entry.verdict),
    }));
    return true;
  }
  return false;
});
