import { writeFileSync } from 'node:fs';
import { launch, sleep } from './cdp.mjs';

const extensionDir = process.argv[2];
const only = process.argv[3];
const chrome = await launch(extensionDir);
const results = {};
const ourErrors = (page) => page.errors.filter((e) => /chrome-extension:|content\.js|feed\.js|watch\.js|search\.js|page-hook\.js|background\.js/.test(e));

async function step(name, run) {
  if (only && !name.startsWith(only)) return;
  try {
    results[name] = await run();
  } catch (error) {
    results[name] = { FAILED: error.message };
  }
  console.log(name, JSON.stringify(results[name]));
}

const sw = await chrome.serviceWorker();
const setStorage = ({ llmApiKey = '', ...values }) => sw.evaluate(`await chrome.storage.local.clear(); await chrome.storage.local.set(${JSON.stringify(values)}); await setApiKey(${JSON.stringify(llmApiKey)}); return true;`);
const getStorage = () => sw.evaluate('return await chrome.storage.local.get(null);');
const base = `chrome-extension://${sw.extensionId}`;
const fakeReply = (reply) => writeFileSync(`${process.env.FAKE_LLM_DIR ?? '/tmp'}/verdict.json`, JSON.stringify(reply));
const FAKE_VERDICT = { related: true, keyword: 'beach trip', spoiler: false, title_spoils: false, confidence: 0.95, reason: 'no plot' };

async function youtube(url) {
  const page = await chrome.page(url);
  const rejected = await page.evaluate(`const b = [...document.querySelectorAll('button')].find((b) => /reject all/i.test(b.textContent)); b?.click(); return !!b;`);
  if (rejected) await sleep(3000);
  return page;
}

await step('service worker', async () => ({ extensionId: sw.extensionId, hasLlm: await sw.evaluate("return typeof chatRequest === 'function' && typeof parseVerdict === 'function';") }));

await step('api key storage', async () => {
  await setStorage({ llmApiKey: 'sk-test-secret', llmEnabled: true });
  const stored = await getStorage();
  return { keyInStorageLocal: JSON.stringify(stored).includes('sk-test-secret'), llmHasKey: stored.llmHasKey, keyFromBackground: (await sw.evaluate('return await getApiKey();')) === 'sk-test-secret' };
});

await step('options page', async () => {
  await setStorage({});
  const page = await chrome.page(`${base}/options.html`);
  const added = await page.evaluate(`
    document.getElementById('keyword').value = 'gta 6';
    document.getElementById('add-keyword').requestSubmit();
    await new Promise((r) => setTimeout(r, 500));
    return { items: [...document.querySelectorAll('#keyword-list strong')].map((e) => e.textContent), providers: document.getElementById('llm-provider').options.length };
  `);
  return { ...added, stored: (await getStorage()).keywords, errors: page.errors };
});

await step('keyword backup', async () => {
  await setStorage({ keywords: [{ term: 'severance', aliases: ['innie'], note: 'S2', period: 'forever', expires: null }], llmApiKey: 'secret-key' });
  const page = await chrome.page(`${base}/options.html`);
  await sleep(500);
  const result = await page.evaluate(`
    let blob;
    URL.createObjectURL = (b) => { blob = b; return 'blob:test'; };
    HTMLAnchorElement.prototype.click = function () { window.downloadName = this.download; };
    document.getElementById('export-keywords').click();
    await new Promise((r) => setTimeout(r, 300));
    const exported = await blob.text();
    const backup = JSON.parse(exported);
    backup.keywords.push({ term: 'gta 6', aliases: ['gta vi'] }, { term: 'SEVERANCE' });
    const input = document.getElementById('import-file');
    const files = new DataTransfer();
    files.items.add(new File([JSON.stringify(backup)], 'backup.json', { type: 'application/json' }));
    input.files = files.files;
    input.dispatchEvent(new Event('change'));
    await new Promise((r) => setTimeout(r, 500));
    const bad = new DataTransfer();
    bad.items.add(new File(['{}'], 'other.json'));
    input.files = bad.files;
    input.dispatchEvent(new Event('change'));
    await new Promise((r) => setTimeout(r, 300));
    return { downloadName: window.downloadName, keyInExport: exported.includes('secret-key'), exportedTerms: JSON.parse(exported).keywords.map((k) => k.term), listed: [...document.querySelectorAll('#keyword-list strong')].map((e) => e.textContent), badStatus: document.getElementById('keyword-status').textContent };
  `);
  return { ...result, stored: (await getStorage()).keywords.map((k) => [k.term, k.aliases]), errors: page.errors };
});

await step('alias generation', async () => {
  fakeReply({ aliases: ['gta vi', 'grand theft auto vi'], linked: ['lucia', 'jason', 'gta'] });
  await setStorage({ llmEnabled: true, llmProvider: 'custom', llmBaseUrl: 'http://127.0.0.1:8766/v1', llmApiKey: 'good', llmModel: 'fake-model' });
  const page = await chrome.page(`${base}/options.html`);
  const status = await page.evaluate(`
    document.getElementById('keyword').value = 'gta 6';
    document.getElementById('add-keyword').requestSubmit();
    await new Promise((r) => setTimeout(r, 2500));
    return document.getElementById('keyword-status').textContent;
  `);
  return { status, stored: (await getStorage()).keywords, errors: page.errors };
});

await step('popup page', async () => {
  await setStorage({ shortsSkipped: 3, videosBlurred: 7, keywords: [{ term: 'x', expires: 1 }] });
  const page = await chrome.page(`${base}/popup.html`);
  return { ...(await page.evaluate(`return { skipped: document.getElementById('shorts-skipped').value, blurred: document.getElementById('videos-blurred').value, expired: document.getElementById('expired').textContent.trim().replace(/\\s+/g, ' '), on: document.getElementById('enabled').checked };`)), errors: page.errors };
});

await step('shorts skip', async () => {
  await setStorage({ keywords: [{ term: 'belongings' }] });
  const page = await youtube('https://www.youtube.com/shorts/LP1n6Y-e_IQ');
  await page.navigate('https://www.youtube.com/shorts/LP1n6Y-e_IQ');
  const outcome = await page.evaluate(`
    const t0 = Date.now();
    while (Date.now() - t0 < 20000 && location.pathname.includes('LP1n6Y-e_IQ')) await new Promise((r) => setTimeout(r, 250));
    await new Promise((r) => setTimeout(r, 1500));
    const v = document.querySelector('#shorts-player video');
    return { movedTo: location.pathname, afterMs: Date.now() - t0, toast: document.querySelector('.spoiler-shield-toast')?.textContent ?? null, announced: document.querySelector('.spoiler-shield-announcer[role="status"]')?.textContent ?? null, landed: { muted: v.muted, playing: !v.paused } };
  `, 30000);
  return { ...outcome, skippedCounter: (await getStorage()).shortsSkipped, ourErrors: ourErrors(page) };
});

await step('shorts no stall', async () => {
  await setStorage({ keywords: [{ term: 'zzqxnomatch' }] });
  const page = await youtube('https://www.youtube.com/shorts/LP1n6Y-e_IQ');
  await page.navigate('https://www.youtube.com/shorts/LP1n6Y-e_IQ');
  return { ...(await page.evaluate(`
    const posted = new Set();
    window.addEventListener('message', (e) => { if (e.data?.source === 'spoiler-shield') posted.add(e.data.videoId); });
    await new Promise((r) => setTimeout(r, 4000));
    const gate = [...document.querySelectorAll('style')].find((s) => s.textContent.startsWith('#shorts-inner-container'));
    const held = [];
    for (let i = 0; i < 25; i++) {
      document.querySelector('#navigation-button-down button')?.click();
      await new Promise((r) => setTimeout(r, 1500));
      if (gate.media !== 'all') continue;
      const id = location.pathname.split('/')[2];
      const slot = document.querySelector('.reel-video-in-sequence-thumbnail[style*="/vi/' + id + '/"]')?.closest('.reel-video-in-sequence-new');
      held.push({ id, titleLink: !!document.querySelector('#shorts-player .ytp-title-link')?.href.includes(id), slot: !!slot, renderer: slot ? [...slot.children].map((c) => c.tagName.toLowerCase()).filter((t) => t.startsWith('ytd-')).join(',') : null, data: posted.has(id), adCreated: !!document.querySelector('#shorts-player.ad-created') });
    }
    return { scrolled: 25, heldAfter1500ms: held };
  `, 120000)), ourErrors: ourErrors(page) };
});

await step('revealed in a feed', async () => {
  await setStorage({ keywords: [{ term: 'gta 6' }], watchGate: true });
  const page = await youtube('https://www.youtube.com/results?search_query=gta+6');
  await page.navigate('https://www.youtube.com/results?search_query=gta+6');
  await sleep(5000);
  const open = (selector) => page.evaluate(`
    const link = [...document.querySelectorAll('[data-spoiler-shield="blurred"] ${selector}')].find((a) => a.getBoundingClientRect().height > 0);
    if (!link) return null;
    link.click(); await new Promise((r) => setTimeout(r, 500)); link.click();
    await new Promise((r) => setTimeout(r, 6000));
    return location.pathname + location.search;
  `, 20000);
  const shortOpened = await open('a[href^="/shorts/"]');
  const short = await page.evaluate(`return { at: location.pathname, blurred: getComputedStyle(document.querySelector('#shorts-inner-container')).filter !== 'none', notice: !!document.querySelector('.spoiler-shield-notice') };`);
  await page.navigate('https://www.youtube.com/results?search_query=gta+6+trailer');
  await sleep(5000);
  const videoOpened = await open('a[href^="/watch"]');
  const video = await page.evaluate(`return { gate: !!document.querySelector('.spoiler-shield-watch-gate'), held: document.documentElement.hasAttribute('data-spoiler-shield-watch-hold') };`);
  return { shortOpened, short, videoOpened, video, ourErrors: ourErrors(page) };
});

await step('shorts switch', async () => {
  await setStorage({ keywords: [{ term: 'belongings' }], shortsSkip: false });
  const page = await youtube('https://www.youtube.com/shorts/LP1n6Y-e_IQ');
  await page.navigate('https://www.youtube.com/shorts/LP1n6Y-e_IQ');
  await sleep(8000);
  const off = await page.evaluate(`return { stillOn: location.pathname.includes('LP1n6Y-e_IQ'), held: getComputedStyle(document.querySelector('#shorts-inner-container')).filter !== 'none', toast: document.querySelector('.spoiler-shield-toast')?.textContent ?? null };`);
  await sw.evaluate('await chrome.storage.local.set({ shortsSkip: true }); return true;');
  const on = await page.evaluate(`
    const t0 = Date.now();
    while (Date.now() - t0 < 15000 && location.pathname.includes('LP1n6Y-e_IQ')) await new Promise((r) => setTimeout(r, 250));
    return { movedTo: location.pathname, afterMs: Date.now() - t0 };
  `, 20000);
  return { off, turnedOn: on, ourErrors: ourErrors(page) };
});

await step('feed blur', async () => {
  await setStorage({ keywords: [{ term: 'severance' }] });
  const page = await youtube('https://www.youtube.com/results?search_query=severance+season+2');
  await page.navigate('https://www.youtube.com/results?search_query=severance+season+2');
  await sleep(5000);
  return { ...(await page.evaluate(`const cards = [...document.querySelectorAll('ytd-video-renderer')]; return { cards: cards.length, blurred: cards.filter((c) => c.dataset.spoilerShield === 'blurred').length, labels: [...new Set(cards.map((c) => getComputedStyle(c.querySelector('ytd-thumbnail'), '::after').content))], adsTouched: document.querySelectorAll('ytd-ad-slot-renderer [data-spoiler-shield]').length, toast: document.querySelector('.spoiler-shield-toast')?.textContent ?? null };`)), ourErrors: ourErrors(page) };
});

await step('feed remove', async () => {
  await setStorage({ keywords: [{ term: 'severance' }], feedRemove: true });
  const page = await youtube('https://www.youtube.com/results?search_query=severance+season+2');
  await page.navigate('https://www.youtube.com/results?search_query=severance+season+2');
  await sleep(5000);
  return { ...(await page.evaluate(`
    const matched = [...document.querySelectorAll('[data-spoiler-shield="blurred"]')];
    const shown = (e) => e.getBoundingClientRect().height > 0;
    const shortSlots = [...document.querySelectorAll('.ytGridShelfViewModelGridShelfItem')].filter((slot) => slot.querySelector('[data-spoiler-shield="blurred"]'));
    return { matched: matched.length, stillShown: matched.filter(shown).length, shortSlotsShown: shortSlots.filter(shown).length, unmatchedShown: [...document.querySelectorAll('ytd-video-renderer:not([data-spoiler-shield="blurred"])')].filter(shown).length, toast: document.querySelector('.spoiler-shield-toast')?.textContent ?? null };
  `)), ourErrors: ourErrors(page) };
});

await step('feed linked names', async () => {
  await setStorage({ keywords: [{ term: 'zzqxnomatch', linked: ['gta', 'trailer'] }] });
  const page = await youtube('https://www.youtube.com/results?search_query=gta+6+trailer');
  await page.navigate('https://www.youtube.com/results?search_query=gta+6+trailer');
  await sleep(5000);
  return { ...(await page.evaluate(`
    const cards = [...document.querySelectorAll('ytd-video-renderer')].map((c) => ({ title: c.querySelector('#video-title')?.textContent.toLowerCase() ?? '', blurred: c.dataset.spoilerShield === 'blurred' }));
    const both = (t) => /\\bgta\\b/.test(t) && /\\btrailer\\b/.test(t);
    return { cards: cards.length, bothBlurred: cards.filter((c) => both(c.title) && c.blurred).length, bothShown: cards.filter((c) => both(c.title) && !c.blurred).length, oneBlurred: cards.filter((c) => !both(c.title) && c.blurred).length, oneShown: cards.filter((c) => !both(c.title) && !c.blurred).length };
  `)), ourErrors: ourErrors(page) };
});

await step('feed movie card', async () => {
  await setStorage({ keywords: [{ term: 'the batman' }] });
  const page = await youtube('https://www.youtube.com/results?search_query=the+batman+full+movie');
  await page.navigate('https://www.youtube.com/results?search_query=the+batman+full+movie');
  await sleep(5000);
  return { ...(await page.evaluate(`const card = document.querySelector('ytd-movie-renderer'); return card ? { state: card.dataset.spoilerShield ?? null, thumbFilter: getComputedStyle(card.querySelector('ytd-thumbnail img')).filter, durationVisibility: getComputedStyle(card.querySelector('ytd-thumbnail-overlay-time-status-renderer')).visibility, label: getComputedStyle(card.querySelector('ytd-thumbnail'), '::after').content, labelFilter: getComputedStyle(card.querySelector('ytd-thumbnail')).filter } : { state: 'no movie card on the page' };`)), ourErrors: ourErrors(page) };
});

await step('feed title modes and reveal', async () => {
  await setStorage({ keywords: [{ term: 'severance' }], titleMode: 'blur_when_matched' });
  const page = await youtube('https://www.youtube.com/results?search_query=severance+season+2');
  await page.navigate('https://www.youtube.com/results?search_query=severance+season+2');
  await sleep(5000);
  const titleBlurred = await page.evaluate("const c = document.querySelector('ytd-video-renderer[data-spoiler-shield=blurred]'); return getComputedStyle(c.querySelector('#video-title')).filter;");
  const reveal = await page.evaluate(`
    const card = document.querySelectorAll('ytd-video-renderer[data-spoiler-shield=blurred]')[1];
    const before = location.href;
    card.querySelector('a#thumbnail').click();
    await new Promise((r) => setTimeout(r, 1000));
    return { stayed: location.href === before, state: card.dataset.spoilerShield, thumbFilter: getComputedStyle(card.querySelector('ytd-thumbnail img')).filter };
  `);
  const box = await page.evaluate("const a = document.querySelectorAll('ytd-video-renderer[data-spoiler-shield=blurred] a#thumbnail')[2]; a.scrollIntoView({ block: 'center' }); const r = a.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };");
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y });
  await sleep(2600);
  const peek = await page.evaluate("const c = document.querySelectorAll('ytd-video-renderer')[[...document.querySelectorAll('ytd-video-renderer')].findIndex((e) => e.dataset.spoilerShield === 'peeking')]; return c ? getComputedStyle(c.querySelector('ytd-thumbnail img')).filter : 'no card peeking';");
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });
  await sleep(500);
  const afterLeave = await page.evaluate("return document.querySelectorAll('[data-spoiler-shield=peeking]').length;");
  return { titleBlurred, reveal, peekFilter: peek, peekingAfterLeave: afterLeave, ourErrors: ourErrors(page) };
});

await step('off switch and expired keyword', async () => {
  const outcomes = {};
  for (const [name, values] of [['off', { enabled: false, keywords: [{ term: 'belongings' }] }], ['expired', { keywords: [{ term: 'belongings', period: '7', expires: Date.now() - 1000 }] }]]) {
    await setStorage(values);
    const page = await youtube('https://www.youtube.com/shorts/LP1n6Y-e_IQ');
    await page.navigate('https://www.youtube.com/shorts/LP1n6Y-e_IQ');
    await sleep(8000);
    outcomes[name] = await page.evaluate("return { stillOn: location.pathname.includes('LP1n6Y-e_IQ'), held: getComputedStyle(document.querySelector('#shorts-inner-container')).filter !== 'none' };");
  }
  return outcomes;
});

await step('shorts ads', async () => {
  await setStorage({ keywords: [{ term: 'shorts' }, { term: 'sponsored' }] });
  const page = await youtube('https://www.youtube.com/shorts');
  await page.navigate('https://www.youtube.com/shorts');
  await sleep(4000);
  const found = await page.evaluate(`
    for (let i = 0; i < 25; i++) {
      if (document.querySelector('#shorts-player.ad-created')) {
        const at = location.pathname;
        await new Promise((r) => setTimeout(r, 6000));
        return { adAt: at, stillOnAd: location.pathname === at, held: getComputedStyle(document.querySelector('#shorts-inner-container')).filter !== 'none', title: document.querySelector('#shorts-player .ytp-title-link')?.textContent.trim() };
      }
      document.querySelector('#navigation-button-down button')?.click();
      await new Promise((r) => setTimeout(r, 2500));
    }
    return { noAdSeenIn: 25 };
  `, 120000);
  return { ...found, ourErrors: ourErrors(page) };
});

await step('shorts after ad', async () => {
  await setStorage({ keywords: [{ term: 'zzqxnomatch' }] });
  const page = await youtube('https://www.youtube.com/shorts');
  await page.navigate('https://www.youtube.com/shorts');
  await sleep(4000);
  const found = await page.evaluate(`
    let before = null;
    for (let i = 0; i < 30; i++) {
      if (document.querySelector('#shorts-player.ad-created')) return { ad: location.pathname, before };
      before = { path: location.pathname, title: document.querySelector('#shorts-player .ytp-title-link')?.textContent.trim() };
      document.querySelector('#navigation-button-down button')?.click();
      await new Promise((r) => setTimeout(r, 2500));
    }
    return null;
  `, 120000);
  if (!found?.before?.title) return { noAdSeenIn: 30 };
  const term = found.before.title.split(/\s+/).filter((w) => /^\p{L}+$/u.test(w)).sort((a, b) => b.length - a.length)[0];
  await sw.evaluate(`await chrome.storage.local.set({ keywords: [{ term: ${JSON.stringify(term)} }] }); return true;`);
  const outcome = await page.evaluate(`
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const gate = () => [...document.querySelectorAll('style')].find((s) => s.textContent.startsWith('#shorts-inner-container')).media === 'all';
    const id = (path) => path.split('/')[2];
    const before = ${JSON.stringify(found.before.path)};
    const ad = ${JSON.stringify(found.ad)};
    const slotOf = (v) => document.querySelector('.reel-video-in-sequence-thumbnail[style*="/vi/' + v + '/"]')?.closest('.reel-video-in-sequence-new');
    const go = (dir) => document.querySelector('#navigation-button-' + dir + ' button').click();
    go('up'); await sleep(4500);
    const firstUpSkippedUp = location.pathname !== before && location.pathname !== ad;
    go('down'); await sleep(4500);
    const onAd = location.pathname === ad;
    const from = location.pathname; go('up'); while (location.pathname === from) await sleep(1);
    const staleAdMarker = Boolean(slotOf(id(location.pathname))?.querySelector('ytd-ad-slot-renderer'));
    const shown = [];
    for (let i = 0; i < 16; i++) { await sleep(250); shown.push(location.pathname === before && !gate()); }
    const endedAbove = location.pathname !== before && location.pathname !== ad;
    go('down'); await sleep(4500); go('down'); await sleep(3000);
    const v = document.querySelector('#shorts-player video');
    const released = { blurred: gate(), muted: v.muted, playing: !v.paused };
    return { firstUpSkippedUp, onAd, staleAdMarker, shownUnblurred: shown.some(Boolean), endedAbove, released };
  `, 60000);
  return { term, ...outcome, ourErrors: ourErrors(page) };
});

await step('search suggestions', async () => {
  await setStorage({ keywords: [{ term: 'gta 6' }] });
  const page = await youtube('https://www.youtube.com/');
  await page.navigate('https://www.youtube.com/');
  await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await page.evaluate(`document.querySelector('yt-searchbox input:not([type=file])').focus(); return true;`);
  await page.send('Input.insertText', { text: 'gta' });
  await page.evaluate(`const i = document.querySelector('yt-searchbox input:not([type=file])'); if (!i.value) { i.value = 'gta'; i.dispatchEvent(new InputEvent('input', { bubbles: true, data: 'gta', inputType: 'insertText' })); } return { found: !!i, value: i.value, inputs: document.querySelectorAll('yt-searchbox input:not([type=file])').length };`);
  await sleep(3000);
  return { ...(await page.evaluate(`const rows = [...document.querySelectorAll('.ytSuggestionComponentSuggestion')]; return { rows: rows.length, shown: rows.filter((r) => r.style.display !== 'none').map((r) => r.textContent.trim()), typed: document.querySelector('yt-searchbox input:not([type=file])').value };`)), ourErrors: ourErrors(page) };
});

await step('watch gate', async () => {
  await setStorage({ keywords: [{ term: 'severance' }], watchGate: true });
  const page = await youtube('https://www.youtube.com/watch?v=_UXKlYvLGJY');
  await page.navigate('https://www.youtube.com/watch?v=_UXKlYvLGJY');
  await sleep(5000);
  const gated = await page.evaluate(`const v = document.querySelector('#movie_player video'); return { gate: document.querySelector('.spoiler-shield-watch-gate')?.innerText.replace(/\\s+/g, ' ') ?? null, paused: v?.paused };`);
  const shown = await page.evaluate(`document.querySelector('.spoiler-shield-watch-gate button')?.click(); await new Promise((r) => setTimeout(r, 2000)); return { gate: !!document.querySelector('.spoiler-shield-watch-gate'), paused: document.querySelector('#movie_player video')?.paused };`);
  return { gated, afterShowAnyway: shown, ourErrors: ourErrors(page) };
});

await step('watch hide time', async () => {
  const timeline = `const p = document.querySelector('#movie_player'); return { hidden: ['.ytp-time-wrapper', '.ytp-progress-bar-container'].map((s) => getComputedStyle(p.querySelector(s)).visibility), gate: !!document.querySelector('.spoiler-shield-watch-gate'), paused: p.querySelector('video')?.paused };`;
  await setStorage({ keywords: [{ term: 'severance' }], watchHideTime: true });
  const page = await youtube('https://www.youtube.com/watch?v=_UXKlYvLGJY');
  await page.navigate('https://www.youtube.com/watch?v=_UXKlYvLGJY');
  await sleep(5000);
  const matching = await page.evaluate(timeline);
  await setStorage({ keywords: [{ term: 'unrelated words' }], watchHideTime: true });
  await page.navigate('https://www.youtube.com/watch?v=mqqft2x_Aa4');
  await sleep(5000);
  return { matching, notMatching: await page.evaluate(timeline), ourErrors: ourErrors(page) };
});

await step('llm verdict', async () => {
  fakeReply(FAKE_VERDICT);
  const llm = JSON.parse(process.env.SMOKE_LLM ?? '{"llmProvider":"custom","llmBaseUrl":"http://127.0.0.1:8766/v1","llmApiKey":"good","llmModel":"fake-model"}');
  await setStorage({ keywords: [{ term: 'beach trip', aliases: ['belongings'], note: `chrome ${Date.now()}`, mode: 'spoilers' }], llmEnabled: true, ...llm });
  const page = await youtube('https://www.youtube.com/shorts/LP1n6Y-e_IQ');
  await page.navigate('https://www.youtube.com/shorts/LP1n6Y-e_IQ');
  await sleep(Number(process.env.SMOKE_LLM_WAIT ?? 10000));
  return { verdictsAsked: await sw.evaluate("return Object.entries(await chrome.storage.local.get(null)).filter(([k]) => k.startsWith('verdict:')).map(([, v]) => v.verdict);"), ...(await page.evaluate(`return { stillOn: location.pathname, held: getComputedStyle(document.querySelector('#shorts-inner-container')).filter !== 'none', paused: document.querySelector('#shorts-player video')?.paused, toast: document.querySelector('.spoiler-shield-toast')?.textContent ?? null };`)), ourErrors: ourErrors(page) };
});

await step('filter mode everything skips the llm', async () => {
  const llm = JSON.parse(process.env.SMOKE_LLM ?? '{"llmProvider":"custom","llmBaseUrl":"http://127.0.0.1:8766/v1","llmApiKey":"good","llmModel":"fake-model"}');
  await setStorage({ keywords: [{ term: 'beach trip', aliases: ['belongings'], note: `chrome all ${Date.now()}` }], llmEnabled: true, ...llm });
  const settings = await chrome.page(`${base}/options.html`);
  await sleep(1000);
  const ui = await settings.evaluate(`return { mode: document.getElementById('mode-0')?.value, warning: !document.querySelector('#mode-0 ~ p.status').hidden };`);
  await chrome.send('Target.closeTarget', { targetId: settings.targetId });
  const page = await youtube('https://www.youtube.com/shorts/LP1n6Y-e_IQ');
  await page.navigate('https://www.youtube.com/shorts/LP1n6Y-e_IQ');
  await sleep(5000);
  return { ui, verdictsAsked: (await sw.evaluate("return Object.entries(await chrome.storage.local.get(null)).filter(([k]) => k.startsWith('verdict:')).map(([, v]) => v.verdict);")).length, movedTo: await page.evaluate('return location.pathname;'), ourErrors: ourErrors(page) };
});

chrome.close();
process.exit(0);
