let feedBlur = true;
let feedRemove = false;
let titleMode = 'always_visible';
let hoverPeek = true;
let peekCard;
let peekTimer;
let scanTimer;
let reportTimer;
const pendingReport = new Map();
const countedIds = new Set();

const feedStyle = document.createElement('style');
feedStyle.textContent = `
  [data-spoiler-shield="blurred"] :is(${SELECTORS.cardThumbnail}) img { filter: blur(24px); clip-path: inset(0 round 12px); }
  [data-spoiler-shield="blurred"] :is(${SELECTORS.cardThumbnail})::after {
    content: var(--spoiler-shield-term); position: absolute; top: 50%; left: 50%; z-index: 1; transform: translate(-50%, -50%);
    max-width: calc(100% - 32px); padding: 2px 8px; border-radius: 4px; overflow: hidden;
    background: rgb(0 0 0 / 0.75); color: #fff; font: 500 12px/18px Roboto, Arial, sans-serif;
    white-space: nowrap; text-overflow: ellipsis; pointer-events: none;
  }
  :is([data-spoiler-shield="blurred"], [data-spoiler-shield="peeking"]) :is(${SELECTORS.cardDuration}, ${SELECTORS.cardHoverPreview}) { visibility: hidden; }
  [data-spoiler-shield="blurred"][data-spoiler-shield-title="blurred"] :is(${SELECTORS.cardTitle}) { filter: blur(6px); }
  [data-spoiler-shield-preview] :is(${SELECTORS.inlinePreview}) { visibility: hidden !important; }
  [data-spoiler-shield-remove] :is([data-spoiler-shield="blurred"], :is(${SELECTORS.feedCardSlot}):has([data-spoiler-shield="blurred"]), [data-spoiler-shield-emptied]) { display: none !important; }
`;
document.documentElement.append(feedStyle);

function cardVideoId(card) {
  const href = card.querySelector(SELECTORS.cardLink)?.href;
  if (!href) return null;
  const url = new URL(href);
  return url.searchParams.get('v') ?? url.pathname.match(/^\/shorts\/([\w-]+)/)?.[1] ?? null;
}

function cardFields(card) {
  return [SELECTORS.cardTitle, SELECTORS.cardMeta]
    .flatMap((selector) => Array.from(card.querySelectorAll(selector), (element) => element.textContent.trim()));
}

// YouTube reuses card elements for new videos, and a card's title can render after its link, so
// a card is (re)checked whenever its video ID or title changes, and not before it has a title.
function scan() {
  scanTimer = undefined;
  const keywordsNow = activeKeywords(keywords, Date.now());
  const active = enabled && feedBlur && keywordsNow.length > 0;
  for (const card of document.querySelectorAll(SELECTORS.feedCard)) {
    const id = cardVideoId(card);
    const title = card.querySelector(SELECTORS.cardTitle)?.textContent.trim();
    if (!id || !title) continue;
    const key = `${id}|${title}`;
    if (card.dataset.spoilerShieldKey === key) continue;
    card.dataset.spoilerShieldKey = key;
    delete card.dataset.spoilerShield;
    delete card.dataset.spoilerShieldTitle;
    if (!active || card.closest(SELECTORS.feedAd) || card.querySelector(SELECTORS.feedAd)) continue;
    const term = findMatch(cardFields(card), keywordsNow);
    if (!term) continue;
    card.dataset.spoilerShield = 'blurred';
    card.style.setProperty('--spoiler-shield-term', JSON.stringify(term));
    if (titleMode !== 'always_visible') card.dataset.spoilerShieldTitle = 'blurred';
    awaitingScreen.set(card, [key, id, term, title]);
    nearScreen.observe(card);
    if (!countedIds.has(id)) {
      countedIds.add(id);
      pendingReport.set(term, (pendingReport.get(term) ?? 0) + 1);
    }
  }
  if (pendingReport.size && !reportTimer) reportTimer = setTimeout(report, 1000);
  guardPreview();
  markEmptiedShelves();
}

// A shelf keeps its heading when every video in it is removed, and CSS :has() can't be nested
// to catch that, so emptied shelves are marked here.
function markEmptiedShelves() {
  if (!feedRemove) return;
  for (const shelf of document.querySelectorAll(SELECTORS.feedShelf)) {
    const slots = [...shelf.querySelectorAll(SELECTORS.feedCardSlot)];
    const emptied = slots.length > 0 && slots.every((slot) => slot.querySelector('[data-spoiler-shield="blurred"]'));
    shelf.toggleAttribute('data-spoiler-shield-emptied', emptied);
  }
}

// YouTube's hover preview is one page-wide player laid over the card, outside it, so it's hidden
// by the video it shows rather than by where the pointer is.
function guardPreview() {
  const preview = document.querySelector(SELECTORS.inlinePreview);
  const href = preview?.querySelector(SELECTORS.previewLink)?.href;
  const id = href && new URL(href).searchParams.get('v');
  const covered = `:is([data-spoiler-shield="blurred"], [data-spoiler-shield="peeking"])[data-spoiler-shield-key^="${CSS.escape(id ?? '')}|"]`;
  const hide = Boolean(id && document.querySelector(covered));
  document.documentElement.toggleAttribute('data-spoiler-shield-preview', hide);
  if (hide) preview.querySelector('video')?.pause();
}

async function judgeCard(card, key, id, term, title) {
  const meta = Array.from(card.querySelectorAll(SELECTORS.cardMeta), (element) => element.textContent.trim());
  const decision = await judgeVideo(id, term, { title, description: meta.join('\n') }, false);
  if (card.dataset.spoilerShieldKey !== key) return;
  if (!decision.act) {
    delete card.dataset.spoilerShield;
    delete card.dataset.spoilerShieldTitle;
    guardPreview();
    markEmptiedShelves();
  } else if (titleMode === 'blur_if_title_spoils' && decision.verdict && !decision.verdict.title_spoils) {
    delete card.dataset.spoilerShieldTitle;
  }
}

function report() {
  reportTimer = undefined;
  const total = [...pendingReport.values()].reduce((sum, count) => sum + count, 0);
  const terms = [...pendingReport.keys()].map((term) => `"${term}"`).join(', ');
  pendingReport.clear();
  showToast(`${feedRemove ? 'Removed' : 'Blurred'} ${total} ${total === 1 ? 'video' : 'videos'} matching ${terms}`);
  countUp('videosBlurred', total);
}

// Cards are judged only once they come within a screen of the viewport, so the LLM answers for
// what you're looking at first, and cards you never scroll to cost no calls.
const awaitingScreen = new WeakMap();
const nearScreen = new IntersectionObserver((entries) => {
  for (const { target: card, isIntersecting } of entries) {
    if (!isIntersecting) continue;
    nearScreen.unobserve(card);
    const pending = awaitingScreen.get(card);
    awaitingScreen.delete(card);
    if (pending && card.dataset.spoilerShieldKey === pending[0]) judgeCard(card, ...pending);
  }
}, { rootMargin: '100% 0px' });

function rescanFeed() {
  for (const card of document.querySelectorAll('[data-spoiler-shield-key]')) delete card.dataset.spoilerShieldKey;
  scan();
}

new MutationObserver(() => {
  if (!scanTimer) scanTimer = setTimeout(scan, 250);
}).observe(document.documentElement, { childList: true, subtree: true });

window.addEventListener('click', (event) => {
  const card = event.target.closest?.('[data-spoiler-shield="blurred"], [data-spoiler-shield="peeking"]');
  if (!card) return;
  const onThumbnail = event.target.closest(SELECTORS.cardLink);
  const onBlurredTitle = card.dataset.spoilerShieldTitle && event.target.closest(SELECTORS.cardTitle);
  if (!onThumbnail && !onBlurredTitle) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  card.dataset.spoilerShield = 'revealed';
  const id = cardVideoId(card);
  if (id) rememberRevealed(id);
  guardPreview();
}, true);

document.addEventListener('play', guardPreview, true);

function endPeek() {
  clearTimeout(peekTimer);
  if (peekCard?.dataset.spoilerShield === 'peeking') peekCard.dataset.spoilerShield = 'blurred';
  peekCard = undefined;
}

document.addEventListener('pointerover', (event) => {
  const card = event.target.closest?.(SELECTORS.cardLink)?.closest('[data-spoiler-shield="blurred"]');
  if (!hoverPeek || !card || card === peekCard) return;
  endPeek();
  peekCard = card;
  peekTimer = setTimeout(() => {
    if (card.dataset.spoilerShield === 'blurred') card.dataset.spoilerShield = 'peeking';
  }, 2000);
});

document.addEventListener('pointerout', (event) => {
  if (peekCard && !peekCard.contains(event.relatedTarget)) endPeek();
});

chrome.storage.onChanged.addListener((changes) => {
  if (changes.feedBlur) feedBlur = changes.feedBlur.newValue ?? DEFAULTS.feedBlur;
  if (changes.titleMode) titleMode = changes.titleMode.newValue ?? DEFAULTS.titleMode;
  if (changes.hoverPeek) hoverPeek = changes.hoverPeek.newValue ?? DEFAULTS.hoverPeek;
  if (changes.feedRemove) setFeedRemove(changes.feedRemove.newValue ?? DEFAULTS.feedRemove);
  const rescan = ['keywords', 'enabled', 'feedBlur', 'titleMode', ...LLM_KEYS].some((name) => changes[name]);
  if (rescan) rescanFeed();
});

function setFeedRemove(value) {
  feedRemove = value;
  document.documentElement.toggleAttribute('data-spoiler-shield-remove', value);
  markEmptiedShelves();
}

chrome.storage.local.get(defaultsFor('feedBlur', 'feedRemove', 'titleMode', 'hoverPeek')).then((settings) => {
  feedBlur = settings.feedBlur;
  setFeedRemove(settings.feedRemove);
  hoverPeek = settings.hoverPeek;
  titleMode = settings.titleMode;
  rescanFeed();
});
