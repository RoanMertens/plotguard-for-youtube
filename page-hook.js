(() => {
  const post = (details) => {
    if (!details?.videoId) return;
    window.postMessage({
      source: 'spoiler-shield',
      videoId: details.videoId,
      title: details.title ?? '',
      description: details.shortDescription ?? '',
      keywords: details.keywords ?? [],
    }, location.origin);
  };

  const pageFetch = window.fetch;
  window.fetch = async function (...args) {
    const response = await pageFetch.apply(this, args);
    const url = args[0] instanceof Request ? args[0].url : String(args[0]);
    if (url.includes('/youtubei/v1/player') || url.includes('/youtubei/v1/get_watch')) {
      response.clone().json().then((body) => {
        for (const part of [body].flat()) post(part.videoDetails ?? part.playerResponse?.videoDetails);
      }, () => {});
    } else if (url.includes('/youtubei/v1/reel/reel_watch_sequence')) {
      // Some upcoming Shorts' player data is preloaded here, and YouTube then never asks /player.
      response.clone().json().then((body) => {
        for (const entry of body.entries ?? []) post(entry.command?.reelWatchEndpoint?.unserializedPrefetchData?.playerResponse?.videoDetails);
      }, () => {});
    }
    return response;
  };

  document.addEventListener('DOMContentLoaded', () => post(window.ytInitialPlayerResponse?.videoDetails));
})();
