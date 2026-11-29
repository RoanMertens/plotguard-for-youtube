let searchHide = true;
const observedSearchboxes = new WeakSet();
const typedText = new WeakMap();

function filterSuggestions(searchbox) {
  const keywordsNow = activeKeywords(keywords, Date.now());
  const active = enabled && searchHide && keywordsNow.length > 0;
  for (const row of searchbox.querySelectorAll(SELECTORS.suggestionRow)) {
    const text = row.querySelector(SELECTORS.suggestionText)?.textContent ?? row.textContent;
    row.style.display = active && findMatch([text], keywordsNow) ? 'none' : '';
  }
}

function refilterSearchboxes() {
  for (const searchbox of document.querySelectorAll(SELECTORS.searchbox)) filterSuggestions(searchbox);
}

function watchSearchbox(event) {
  const searchbox = event.target.closest?.(SELECTORS.searchbox);
  if (searchbox && event.type === 'input' && event.isTrusted) typedText.set(event.target, event.target.value);
  if (!searchbox || observedSearchboxes.has(searchbox)) return;
  observedSearchboxes.add(searchbox);
  new MutationObserver(() => filterSuggestions(searchbox))
    .observe(searchbox, { childList: true, subtree: true, characterData: true });
  filterSuggestions(searchbox);
}

// YouTube keeps its own list of suggestions, so arrow keys still select a hidden row and copy
// its text into the box. Step past hidden rows with more arrow presses, at most once per row.
// Stepping off the end leaves the last hidden row's text in the box, so put the typed text back.
function skipHiddenSelection(searchbox, input, key) {
  const rows = [...searchbox.querySelectorAll(SELECTORS.suggestionRow)];
  for (let step = 0; step <= rows.length; step++) {
    const selected = rows.find((row) => row.matches(SELECTORS.suggestionHighlighted));
    if (selected?.style.display !== 'none') {
      const typed = typedText.get(input);
      if (!selected && typed !== undefined && input.value !== typed) {
        input.value = typed;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return;
    }
    const keyCode = key === 'ArrowDown' ? 40 : 38;
    input.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, keyCode, bubbles: true }));
  }
}

window.addEventListener('keydown', (event) => {
  if (!event.isTrusted || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
  const searchbox = event.target.closest?.(SELECTORS.searchbox);
  if (searchbox) setTimeout(() => skipHiddenSelection(searchbox, event.target, event.key), 0);
}, true);

window.addEventListener('focusin', watchSearchbox, true);
window.addEventListener('input', watchSearchbox, true);

chrome.storage.onChanged.addListener((changes) => {
  if (changes.searchHide) searchHide = changes.searchHide.newValue ?? DEFAULTS.searchHide;
  if (changes.searchHide || changes.keywords || changes.enabled) refilterSearchboxes();
});

chrome.storage.local.get(defaultsFor('searchHide')).then((settings) => {
  searchHide = settings.searchHide;
});
