document.documentElement.dataset.ssLoaded = '1';
window.addEventListener('message', (e) => {
  if (e.source !== window) return;
  const reply = (name, value) => { document.documentElement.dataset[name] = JSON.stringify(value); };
  const ask = (name, message) => chrome.runtime.sendMessage(message).then((r) => reply(name, r), (err) => reply(name, { rejected: err.message }));
  if (e.data?.ssSet) chrome.storage.local.set(e.data.ssSet).then(() => reply('ssSetDone', true));
  if (e.data?.ssDump) chrome.storage.local.get(null).then((stored) => reply('ssDump', { pageData: [...pageData.keys()], verdicts: [...verdicts], keywords, enabled, gated, stored }));
  if (e.data?.ssFetchKey) ask('ssKeyFetched', { type: 'ssFetchKey' });
  if (e.data?.ssVerdicts) ask('ssVerdicts', { type: 'ssVerdicts' });
  if (e.data?.ssJudge) {
    const t0 = Date.now();
    chrome.runtime.sendMessage({ type: 'judge', ...e.data.ssJudge })
      .then((r) => reply('ssJudged', { r, ms: Date.now() - t0 }), (err) => reply('ssJudged', { rejected: err.message, ms: Date.now() - t0 }));
  }
});
