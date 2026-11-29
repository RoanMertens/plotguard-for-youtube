const DEFAULTS = {
  enabled: true,
  keywords: [],
  shortsSkip: true,
  feedBlur: true,
  feedRemove: false,
  titleMode: 'always_visible',
  hoverPeek: true,
  watchGate: false,
  watchHideTime: false,
  searchHide: true,
  llmEnabled: false,
  llmProvider: 'anthropic',
  llmHasKey: false,
  llmBaseUrl: 'https://api.anthropic.com/v1',
  llmModel: '',
  llmFast: false,
  llmDailyLimit: 200,
  llmUsage: {},
  shortsSkipped: 0,
  videosBlurred: 0,
};

function defaultsFor(...keys) {
  return Object.fromEntries(keys.map((key) => [key, DEFAULTS[key]]));
}

if (typeof module === 'object') module.exports = { DEFAULTS, defaultsFor };
