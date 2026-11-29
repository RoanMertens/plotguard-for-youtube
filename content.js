const pageData = new Map();
const verdicts = new Map();
let lastHref = '';
let keywords = DEFAULTS.keywords;
let enabled = DEFAULTS.enabled;
let shortsSkip = DEFAULTS.shortsSkip;
let checkRun = 0;
let gated = false;
let lastShortId;
let scrolledUp = false;
let skipsInARow = 0;
let unjamming = false;
// After a matching Short from search, YouTube's queue can be nearly all the same topic; past this
// many skips in a row, stop and let the viewer scroll on instead of flicking through them.
const MAX_SKIPS_IN_A_ROW = 5;
let notice;
let toast;
let toastTimer;
let llmErrorShown = false;
const LLM_KEYS = ['llmEnabled', 'llmProvider', 'llmKeyChanged', 'llmBaseUrl', 'llmModel', 'llmFast'];

window.addEventListener('message', (event) => {
  if (event.source !== window || event.data?.source !== 'spoiler-shield') return;
  const { videoId, title, description, keywords } = event.data;
  if (!/^[\w-]{11}$/.test(videoId) || typeof title !== 'string' || typeof description !== 'string'
    || !Array.isArray(keywords) || !keywords.every((tag) => typeof tag === 'string')) return;
  pageData.set(videoId, { title, description, keywords });
  if (pageData.size > 200) pageData.delete(pageData.keys().next().value);
  prefetchShort(videoId);
});

// YouTube loads the next Short's data before it's shown, so its verdict can be ready on arrival.
// Only Shorts in the page's feed count: any script in the page can post this message.
function prefetchShort(videoId) {
  const current = currentShortId();
  if (!current || videoId === current || !enabled || !shortsSkip) return;
  if (!document.querySelector(SELECTORS.shortsSlotThumbnail(videoId))) return;
  const data = pageData.get(videoId);
  const term = findMatch([data.title, data.description, ...data.keywords], activeKeywords(keywords, Date.now()));
  if (term) judgeVideo(videoId, term, { title: data.title, description: data.description, tags: data.keywords }, false);
}

function judgeVideo(videoId, term, data, urgent) {
  if (keywords.find((keyword) => keyword.term === term)?.mode !== 'spoilers') return Promise.resolve({ act: true, by: 'keyword' });
  return chrome.runtime.sendMessage({ type: 'judge', videoId, term, data, urgent })
    .catch((error) => ({ act: true, by: 'error', error: error.message }));
}

function countUp(name, by) {
  chrome.runtime.sendMessage({ type: 'count', name, by }).catch(() => {});
}

function judgeErrorNote(decision) {
  if (llmErrorShown || (!decision.error && decision.by !== 'limit')) return '';
  llmErrorShown = true;
  return decision.by === 'limit'
    ? ' (LLM daily limit reached: using keywords only)'
    : ` (LLM check failed: ${decision.error})`;
}

chrome.storage.onChanged.addListener((changes) => {
  if (!changes.keywords && !changes.enabled && !changes.shortsSkip && !LLM_KEYS.some((key) => changes[key])) return;
  if (changes.keywords) keywords = changes.keywords.newValue ?? DEFAULTS.keywords;
  if (changes.enabled) enabled = changes.enabled.newValue ?? DEFAULTS.enabled;
  if (changes.shortsSkip) shortsSkip = changes.shortsSkip.newValue ?? DEFAULTS.shortsSkip;
  verdicts.clear();
  checkRun++;
  ungate({ resume: true });
  lastHref = '';
  onNavigate();
});

// A video the user chose to see (revealed in a feed, or "Show anyway") plays wherever they open
// it, for the rest of the tab's life.
const REVEALED_KEY = 'spoiler-shield-revealed';

function revealedIds() {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(REVEALED_KEY) ?? '[]'));
  } catch {
    return new Set();
  }
}

function rememberRevealed(id) {
  const revealed = revealedIds();
  revealed.add(id);
  sessionStorage.setItem(REVEALED_KEY, JSON.stringify([...revealed]));
}

function currentShortId() {
  return location.pathname.match(/^\/shorts\/([\w-]+)/)?.[1];
}

function onNavigate() {
  if (location.href === lastHref) return;
  lastHref = location.href;
  notice?.remove();
  const id = currentShortId();
  if (id !== lastShortId) {
    const from = id && lastShortId && shortSlot(lastShortId);
    scrolledUp = Boolean(from && shortSlot(id)?.compareDocumentPosition(from) & Node.DOCUMENT_POSITION_FOLLOWING);
  }
  lastShortId = id;
  const off = !enabled || !shortsSkip || activeKeywords(keywords, Date.now()).length === 0;
  if (id && (off || verdicts.get(id) === null || revealedIds().has(id))) {
    ungate({ resume: false });
  } else if (id) {
    gate();
    checkShort(id);
  } else {
    ungate({ resume: false });
  }
  onWatchNavigate();
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function shortSlot(id) {
  return document.querySelector(SELECTORS.shortsSlotThumbnail(id))?.closest(SELECTORS.shortsSlot);
}

// The URL changes before the title overlay does, so the overlay briefly shows the previous
// Short; the player's title link carries the video ID, so wait until it names this one. Ads are
// only marked once YouTube moves its renderer into the Short's slot, and on a fresh load the
// slots and the next button appear about a second after the title, so wait for that too. The
// page hook's data can arrive after the title. YouTube carries the player into the new slot
// with the previous ad's renderer still inside for about a second, so an ad in the slot only
// counts once the player agrees. Past the deadline, decide with what there is.
async function waitForShort(id) {
  const deadline = Date.now() + 5000;
  for (;;) {
    const link = document.querySelector(SELECTORS.shortsPlayerTitle);
    const title = link?.href.includes(id) ? link.textContent.trim() : null;
    const slot = shortSlot(id);
    const live = slot?.querySelector(`${SELECTORS.shortsRenderer}, ${SELECTORS.shortsAdInSlot}`);
    const staleAd = slot?.querySelector(SELECTORS.shortsAdInSlot) && !document.querySelector(SELECTORS.shortsAdPlayer);
    if (title && live && !staleAd && pageData.has(id)) return { title, slot };
    if (Date.now() > deadline) {
      const known = title ?? pageData.get(id)?.title;
      return known ? { title: known, slot: live ? slot : null } : null;
    }
    await sleep(100);
  }
}

function isAd(slot) {
  return Boolean(slot?.querySelector(SELECTORS.shortsAdInSlot) || document.querySelector(SELECTORS.shortsAdPlayer));
}

function shortChannel(title) {
  const overlayTitle = document.querySelector(SELECTORS.shortsOverlayTitle)?.textContent.trim();
  if (overlayTitle !== title) return '';
  return document.querySelector(SELECTORS.shortsChannel)?.innerText.trim().split('\n')[0] ?? '';
}

function readFields(id, title) {
  const data = pageData.get(id);
  const fields = [title, shortChannel(title)];
  if (data) fields.push(data.title, data.description, ...data.keywords);
  return fields;
}

async function checkShort(id) {
  const run = ++checkRun;
  const stale = () => run !== checkRun || currentShortId() !== id;
  const short = await waitForShort(id);
  if (stale()) return;
  if (!short || isAd(short.slot)) return ungate({ resume: true });

  let term = verdicts.get(id);
  let note = '';
  if (term === undefined) {
    term = findMatch(readFields(id, short.title), activeKeywords(keywords, Date.now()));
    if (term) {
      const data = pageData.get(id);
      const decision = await judgeVideo(id, term, {
        title: short.title,
        description: data?.description,
        tags: data?.keywords,
        channel: shortChannel(short.title),
      }, true);
      if (stale()) return;
      if (!decision.act) term = null;
      note = judgeErrorNote(decision);
    }
    verdicts.set(id, term);
  }
  if (stale()) return;
  if (!term) return ungate({ resume: true });
  if (skipsInARow >= MAX_SKIPS_IN_A_ROW) {
    showNotice(`Lots of "${term}" here — scroll on`);
    return unjam();
  }

  if (await skipShort(id, stale, scrolledUp)) {
    skipsInARow++;
    showToast(`Skipped: matched "${term}"${note}`);
    countUp('shortsSkipped', 1);
  } else if (!stale()) {
    showNotice('Possible spoiler — scroll on');
    unjam();
  }
}

// A video paused right after scrolling up makes YouTube ignore its arrow keys and buttons until
// it has played, so a held Short the viewer has to scroll past by hand plays a moment, muted and
// still blurred.
async function unjam() {
  const video = document.querySelector(SELECTORS.shortsVideo);
  if (!video || !scrolledUp) return;
  const { muted } = video;
  video.muted = true;
  unjamming = true;
  await video.play().catch(() => {});
  await sleep(300);
  unjamming = false;
  if (gated) video.pause();
  video.muted = muted;
}

// YouTube ignores a skip for a moment after a fresh load, so retry. A skip that took moves
// YouTube's player renderer out of this Short's slot within a few ms, well before the URL
// changes; if that hasn't happened 400 ms after a try, it was ignored. Without that signal
// (renderer never seen in the slot), wait the full 1.5 s, or one slow skip plus a retry would
// skip two Shorts.
function rendererInSlot(id) {
  return Boolean(shortSlot(id)?.querySelector(SELECTORS.shortsRenderer));
}

// Skip the way the user was going, or scrolling back up past a match bounces them down again.
// Down uses YouTube's own button when it's shown: right after a page load YouTube snaps its
// scroller back to the first Short. Up, and a hidden or empty button, use the snapping scroller:
// the buttons ignore clicks while a video paused right after scrolling up stays paused.
async function skipShort(id, stale, up) {
  for (let tries = 0; tries < 8 && !stale(); tries++) {
    const watchable = rendererInSlot(id);
    const button = document.querySelector(up ? SELECTORS.shortsPreviousButton : SELECTORS.shortsNextButton);
    const scroller = document.querySelector(SELECTORS.shortsScroller);
    if (!up && button?.offsetHeight) button.click();
    else if (scroller?.scrollHeight > scroller?.clientHeight) scroller.scrollBy({ top: (up ? -1 : 1) * scroller.clientHeight });
    else button?.click();
    const clickedAt = Date.now();
    let took = !watchable;
    while (currentShortId() === id && Date.now() - clickedAt < (took ? 1500 : 400)) {
      await sleep(50);
      if (!took && !rendererInSlot(id)) took = true;
    }
    if (currentShortId() !== id) break;
  }
  const now = currentShortId();
  return Boolean(now) && now !== id;
}

const gateStyle = document.createElement('style');
gateStyle.textContent = `${SELECTORS.shortsContainer} { filter: blur(40px); }`;
gateStyle.media = 'not all';
document.documentElement.append(gateStyle);

document.addEventListener('play', (event) => {
  if (gated && !unjamming) event.target.pause();
}, true);

function gate() {
  if (gated) return;
  gated = true;
  gateStyle.media = 'all';
  for (const video of document.querySelectorAll('video')) video.pause();
}

function ungate({ resume }) {
  skipsInARow = 0;
  if (!gated) return;
  gated = false;
  gateStyle.media = 'not all';
  notice?.remove();
  if (resume) document.querySelector(SELECTORS.shortsVideo)?.play().catch(() => {});
}

let announcer;

// Screen readers often skip a status region that is added, or shown again, with its text already
// set, so one stays on the page and only its text changes.
function announce(text) {
  if (!announcer) {
    announcer = document.createElement('div');
    announcer.className = 'spoiler-shield-announcer';
    announcer.setAttribute('role', 'status');
    document.body.append(announcer);
  }
  announcer.textContent = '';
  setTimeout(() => { announcer.textContent = text; }, 100);
}

function showNotice(text) {
  notice = document.createElement('div');
  notice.className = 'spoiler-shield-notice';
  notice.textContent = text;
  document.body.append(notice);
  announce(text);
}

function showToast(text) {
  if (!toast) {
    toast = document.createElement('div');
    toast.className = 'spoiler-shield-toast';
    toast.hidden = true;
    document.body.append(toast);
  }
  toast.textContent = text;
  toast.hidden = false;
  announce(text);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3000);
}

chrome.storage.local.get(defaultsFor('keywords', 'enabled', 'shortsSkip')).then((settings) => {
  keywords = settings.keywords;
  enabled = settings.enabled;
  shortsSkip = settings.shortsSkip;
  document.addEventListener('yt-navigate-finish', onNavigate);
  setInterval(onNavigate, 250);
  onNavigate();
  rescanFeed();
});
