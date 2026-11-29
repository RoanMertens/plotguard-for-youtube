import { spawn } from 'node:child_process';

// Gemini Nano only runs in branded Chrome, which ignores --load-extension, so the extension is
// loaded through DevTools' Extensions.loadUnpacked, which needs a pipe connection, not a port.
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const [, , profile, extensionDir] = process.argv;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const proc = spawn(CHROME, [
  '--headless=new', '--remote-debugging-pipe', '--enable-unsafe-extension-debugging', `--user-data-dir=${profile}`,
  '--mute-audio', '--no-first-run', '--no-default-browser-check',
  '--enable-features=OptimizationGuideOnDeviceModel:BypassPerfRequirement/true', 'about:blank',
], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
process.on('exit', () => proc.kill());
const [, , , toChrome, fromChrome] = proc.stdio;
let buffer = '';
let nextId = 1;
const pending = new Map();
fromChrome.on('data', (chunk) => {
  buffer += chunk.toString();
  for (let end = buffer.indexOf('\0'); end !== -1; end = buffer.indexOf('\0')) {
    const message = JSON.parse(buffer.slice(0, end));
    buffer = buffer.slice(end + 1);
    pending.get(message.id)?.(message);
    pending.delete(message.id);
  }
});
const send = (method, params = {}, sessionId) => new Promise((resolve) => {
  const id = nextId++;
  pending.set(id, resolve);
  toChrome.write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`);
});

const loaded = await send('Extensions.loadUnpacked', { path: extensionDir });
if (loaded.error) throw new Error(loaded.error.message);
let worker;
for (let i = 0; i < 50 && !worker; i++) {
  await sleep(200);
  const { targetInfos } = (await send('Target.getTargets')).result;
  worker = targetInfos.find((target) => target.type === 'service_worker' && target.url.includes(loaded.result.id));
}
const { result: { sessionId } } = await send('Target.attachToTarget', { targetId: worker.targetId, flatten: true });
const check = `
  const keyword = { term: 'severance', aliases: ['innie'], note: 'up to S2E4' };
  const titles = ['Severance season 2 finale explained', 'Severance official trailer', 'Severance S2E10 ending breakdown', 'Adam Scott interview'];
  const checks = [];
  for (const title of titles) {
    const start = performance.now();
    const { system, user } = buildPrompt(keyword, { title });
    const reply = await askModel({ provider: 'builtin' }, system, user).catch((error) => error.message);
    let spoiler;
    try {
      ({ spoiler } = parseVerdict(reply));
    } catch {
      spoiler = \`unreadable: \${reply.slice(0, 120)}\`;
    }
    checks.push({ title, spoiler, ms: Math.round(performance.now() - start) });
  }
  return { availability: await builtinAvailability(), checks };
`;
const reply = await send('Runtime.evaluate', { expression: `(async () => { ${check} })()`, awaitPromise: true, returnByValue: true, timeout: 600000 }, sessionId);
console.log(JSON.stringify(reply.result?.result?.value ?? reply, null, 2));
process.exit(0);
