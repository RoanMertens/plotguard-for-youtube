import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME ?? `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1255/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function launch(extensionDir, port = 9333) {
  const profile = mkdtempSync(join(tmpdir(), 'chrome-profile-'));
  const proc = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    `--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`,
    ...(process.env.CHROME_FLAGS ? process.env.CHROME_FLAGS.split(' ') : []), '--mute-audio', '--no-first-run', '--no-default-browser-check', '--window-size=1280,900', 'about:blank',
  ], { stdio: 'ignore' });
  process.on('exit', () => proc.kill());
  let version;
  for (let i = 0; i < 50 && !version; i++) {
    await sleep(200);
    version = await fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.json(), () => null);
  }
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }));
  let nextId = 1;
  const pending = new Map();
  const listeners = [];
  ws.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    } else {
      for (const listener of listeners) listener(message);
    }
  });
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });

  async function attach(targetId) {
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const evaluate = async (expression, timeout = 30000) => {
      const { result, exceptionDetails } = await send('Runtime.evaluate', {
        expression: `(async () => { ${expression} })()`, awaitPromise: true, returnByValue: true, timeout,
      }, sessionId);
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    };
    return { sessionId, evaluate, send: (method, params) => send(method, params, sessionId) };
  }

  async function serviceWorker() {
    for (let i = 0; i < 50; i++) {
      const { targetInfos } = await send('Target.getTargets');
      for (const worker of targetInfos.filter((t) => t.type === 'service_worker' && t.url.startsWith('chrome-extension://'))) {
        const session = await attach(worker.targetId);
        const name = await Promise.race([session.evaluate('return chrome.runtime?.getManifest?.().name;').catch(() => null), sleep(2000)]);
        if (name === 'Spoiler Shield for YouTube') return { ...session, extensionId: new URL(worker.url).host };
      }
      await sleep(200);
    }
    throw new Error('Extension service worker never started');
  }

  async function page(url) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const session = await attach(targetId);
    const errors = [];
    listeners.push((message) => {
      if (message.sessionId !== session.sessionId) return;
      if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
      if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') errors.push(message.params.args.map((a) => a.value ?? a.description).join(' '));
    });
    await session.send('Runtime.enable');
    await session.send('Page.enable');
    const navigate = async (to) => {
      await session.send('Page.navigate', { url: to });
      await sleep(1500);
    };
    await navigate(url);
    return { ...session, errors, navigate, targetId };
  }

  return { send, serviceWorker, page, close: () => { ws.close(); proc.kill(); } };
}
