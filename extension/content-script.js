(() => {
  'use strict';

  let dwellStart = Date.now();
  let lastUrl = location.href;
  let reported = false;

  // --- Platform detection ---
  function getPlatform() {
    const h = location.hostname;
    if (h.includes('twitter.com') || h.includes('x.com')) return 'x';
    if (h.includes('linkedin.com')) return 'linkedin';
    if (h.includes('reddit.com')) return 'reddit';
    if (h.includes('youtube.com')) return 'youtube';
    if (h.includes('amazon.')) return 'amazon';
    return 'web';
  }

  function getMeta(name) {
    const el = document.querySelector(`meta[property="${name}"], meta[name="${name}"]`);
    return el ? el.getAttribute('content') : '';
  }

  function baseSignal(action, extra = {}) {
    return {
      url: location.href,
      title: document.title,
      description: getMeta('og:description') || getMeta('description') || '',
      image: getMeta('og:image') || '',
      action,
      platform: getPlatform(),
      timestamp: new Date().toISOString(),
      ...extra
    };
  }

  function send(signal) {
    chrome.runtime.sendMessage({ type: 'taste_signal', signal });
  }

  // --- Dwell time ---
  function reportDwell() {
    if (reported) return;
    const seconds = Math.round((Date.now() - dwellStart) / 1000);
    if (seconds >= 10) {
      reported = true;
      send(baseSignal('dwell', { dwell_seconds: seconds }));
    }
  }

  // Report on visibility change or unload
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) reportDwell();
    else { dwellStart = Date.now(); reported = false; }
  });
  window.addEventListener('beforeunload', reportDwell);

  // Also report periodically for long sessions
  setInterval(() => {
    if (!document.hidden && !reported) {
      const seconds = Math.round((Date.now() - dwellStart) / 1000);
      if (seconds >= 30) {
        send(baseSignal('dwell', { dwell_seconds: seconds }));
        dwellStart = Date.now(); // reset for next interval
      }
    }
  }, 30000);

  // --- Text selection ---
  document.addEventListener('mouseup', () => {
    const text = window.getSelection().toString().trim();
    if (text.length > 20) {
      send(baseSignal('highlight', { highlight_text: text.slice(0, 500) }));
    }
  });

  // --- SPA navigation detection ---
  const observer = new MutationObserver(() => {
    if (location.href !== lastUrl) {
      reportDwell();
      lastUrl = location.href;
      dwellStart = Date.now();
      reported = false;
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });

  // --- Platform-specific social action detection ---
  const platform = getPlatform();

  function watchClicks(selector, action, container = document) {
    container.addEventListener('click', (e) => {
      if (e.target.closest(selector)) {
        send(baseSignal(action));
      }
    }, true);
  }

  if (platform === 'x') {
    watchClicks('[data-testid="like"]', 'like');
    watchClicks('[data-testid="unlike"]', 'like');
    watchClicks('[data-testid="retweet"]', 'retweet');
    watchClicks('[data-testid="unretweet"]', 'retweet');
    watchClicks('[data-testid="bookmark"]', 'bookmark');
    watchClicks('[data-testid="removeBookmark"]', 'bookmark');
  }

  if (platform === 'linkedin') {
    watchClicks('.react-button, .reactions-menu-item, button.react-button__trigger', 'like');
    watchClicks('button[aria-label*="Save"]', 'save');
  }

  if (platform === 'reddit') {
    watchClicks('[aria-label="upvote"], button.icon-upvote, .voteButton[aria-label*="upvote"]', 'like');
    watchClicks('button[aria-label*="save"], button[aria-label*="Save"]', 'save');
  }

  if (platform === 'youtube') {
    watchClicks('#like-button button, like-button-view-model button, ytd-toggle-button-renderer button[aria-label*="like" i]', 'like');
    watchClicks('#subscribe-button button, ytd-subscribe-button-renderer button', 'subscribe');
    // Watch time: report every 60s if video is playing
    setInterval(() => {
      const vid = document.querySelector('video');
      if (vid && !vid.paused && vid.currentTime > 10) {
        send(baseSignal('dwell', { dwell_seconds: Math.round(vid.currentTime), watch_time: true }));
      }
    }, 60000);
  }

  if (platform === 'amazon') {
    watchClicks('#add-to-cart-button, [name="submit.add-to-cart"], input[value*="Add to Cart"]', 'cart');
    watchClicks('#add-to-wishlist-button-submit, [aria-label*="Add to List"]', 'save');
  }
})();
