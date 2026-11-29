import { launch, sleep } from './cdp.mjs';

const [extensionDir, seconds = '120'] = process.argv.slice(2);
const chrome = await launch(extensionDir, 9340);
const sw = await chrome.serviceWorker();
const url = 'https://www.youtube.com/results?search_query=severance';

async function run(enabled, noBlur = false) {
  await sw.evaluate(`await chrome.storage.local.clear(); await chrome.storage.local.set({ enabled: ${enabled}, keywords: [{ term: 'severance' }] }); return true;`);
  const page = await chrome.page(url);
  await page.evaluate("const b = [...document.querySelectorAll('button')].find((b) => /reject all/i.test(b.textContent)); b?.click(); return true;");
  await sleep(3000);
  await page.navigate(url);
  await sleep(4000);
  if (noBlur) await page.evaluate("const s = document.createElement('style'); s.textContent = '[data-spoiler-shield] * { filter: none !important; clip-path: none !important; }'; document.head.append(s); return true;");
  await page.send('Performance.enable');
  const metrics = async () => Object.fromEntries((await page.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  const before = await metrics();
  await page.evaluate(`
    window.__longTasks = 0;
    new PerformanceObserver((list) => { window.__longTasks += list.getEntries().length; }).observe({ type: 'longtask' });
    window.__scroller = setInterval(() => window.scrollBy(0, 600), 250);
    return true;
  `);
  await sleep(Number(seconds) * 1000);
  const after = await metrics();
  const result = await page.evaluate(`clearInterval(window.__scroller); return {
    longTasks: window.__longTasks,
    cards: document.querySelectorAll('ytd-video-renderer').length,
    blurred: document.querySelectorAll('[data-spoiler-shield="blurred"]').length,
  };`);
  const delta = (name) => Math.round((after[name] - before[name]) * 1000);
  await chrome.send('Target.closeTarget', { targetId: page.targetId });
  return { mode: enabled ? (noBlur ? 'on, no blur' : 'on') : 'off', scriptMs: delta('ScriptDuration'), taskMs: delta('TaskDuration'), styleMs: delta('RecalcStyleDuration'), layoutMs: delta('LayoutDuration'), ...result };
}

const plan = (process.env.PERF_PLAN ?? 'off,on').split(',');
for (const mode of plan) console.log(JSON.stringify(await run(mode !== 'off', mode === 'noblur')));
chrome.close();
process.exit(0);
