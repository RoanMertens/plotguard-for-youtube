let watchGate = false;
let watchHideTime = false;
let watchGated = false;
let watchRun = 0;
let watchOverlay;
function currentWatchId() {
  return location.pathname === '/watch' ? new URLSearchParams(location.search).get('v') : null;
}

const watchStyle = document.createElement('style');
watchStyle.textContent = `
  ${SELECTORS.watchPlayerAd} .spoiler-shield-watch-gate { display: none; }
  [data-spoiler-shield-watch-hold] ${SELECTORS.watchPlayer}:not(${SELECTORS.watchPlayerAd}) video { filter: blur(40px); }
  [data-spoiler-shield-watch-time] ${SELECTORS.watchPlayer}:not(${SELECTORS.watchPlayerAd}) :is(${SELECTORS.watchTimeline}) { visibility: hidden !important; }
`;
document.documentElement.append(watchStyle);

function mainVideoPlaying(video) {
  return video.closest(SELECTORS.watchPlayer) && !document.querySelector(SELECTORS.watchPlayerAd);
}

document.addEventListener('play', (event) => {
  if (watchGated && mainVideoPlaying(event.target)) event.target.pause();
}, true);

function holdWatch() {
  watchGated = true;
  document.documentElement.setAttribute('data-spoiler-shield-watch-hold', '');
  const video = document.querySelector(`${SELECTORS.watchPlayer} video`);
  if (video && mainVideoPlaying(video)) video.pause();
}

function releaseWatch({ resume }) {
  watchOverlay?.remove();
  watchOverlay = undefined;
  if (!watchGated) return;
  watchGated = false;
  document.documentElement.removeAttribute('data-spoiler-shield-watch-hold');
  if (resume) document.querySelector(`${SELECTORS.watchPlayer} video`)?.play().catch(() => {});
}

function showWatchGate(id) {
  const player = document.querySelector(SELECTORS.watchPlayer);
  if (!player) return;
  watchOverlay?.remove();
  watchOverlay = document.createElement('div');
  watchOverlay.className = 'spoiler-shield-watch-gate';
  const message = document.createElement('p');
  message.textContent = 'May contain spoilers';
  const show = document.createElement('button');
  show.type = 'button';
  show.textContent = 'Show anyway';
  show.addEventListener('click', () => {
    rememberRevealed(id);
    releaseWatch({ resume: true });
  });
  watchOverlay.append(message, show);
  player.append(watchOverlay);
  show.focus();
}

async function onWatchNavigate() {
  const run = ++watchRun;
  const id = currentWatchId();
  const keywordsNow = activeKeywords(keywords, Date.now());
  const gate = watchGate && !revealedIds().has(id);
  const hideTime = Boolean(id && enabled && watchHideTime && keywordsNow.length > 0);
  document.documentElement.toggleAttribute('data-spoiler-shield-watch-time', hideTime);
  if (!id || !enabled || !(gate || hideTime) || keywordsNow.length === 0) {
    return releaseWatch({ resume: Boolean(id) });
  }
  releaseWatch({ resume: false });
  if (gate) holdWatch();
  for (const deadline = Date.now() + 5000; !pageData.has(id) && Date.now() < deadline;) await sleep(100);
  if (run !== watchRun) return;
  const data = pageData.get(id);
  const term = data && findMatch([data.title, data.description, ...data.keywords], keywordsNow);
  const video = term && { title: data.title, description: data.description, tags: data.keywords };
  const decision = term && await judgeVideo(id, term, video, true);
  if (run !== watchRun) return;
  if (decision?.act && gate) showWatchGate(id);
  if (!decision?.act) {
    document.documentElement.removeAttribute('data-spoiler-shield-watch-time');
    releaseWatch({ resume: true });
  }
}

chrome.storage.onChanged.addListener((changes) => {
  if (!changes.watchGate && !changes.watchHideTime) return;
  if (changes.watchGate) watchGate = changes.watchGate.newValue ?? DEFAULTS.watchGate;
  if (changes.watchHideTime) watchHideTime = changes.watchHideTime.newValue ?? DEFAULTS.watchHideTime;
  onWatchNavigate();
});

chrome.storage.local.get(defaultsFor('watchGate', 'watchHideTime')).then((settings) => {
  watchGate = settings.watchGate;
  watchHideTime = settings.watchHideTime;
  onWatchNavigate();
});
