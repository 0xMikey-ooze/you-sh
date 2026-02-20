// Taste Feed — Background Service Worker
'use strict';

const BATCH_INTERVAL_MS = 30000;
const DEDUP_WINDOW_MS = 5 * 60 * 1000;
const DEFAULT_ENDPOINT = 'http://localhost:3847/taste';

let signalBuffer = [];
let enabled = true;
let endpoint = DEFAULT_ENDPOINT;

// Load settings
chrome.storage.local.get(['tf_enabled', 'tf_endpoint'], (r) => {
  if (r.tf_enabled !== undefined) enabled = r.tf_enabled;
  if (r.tf_endpoint) endpoint = r.tf_endpoint;
});

chrome.storage.onChanged.addListener((changes) => {
  if (changes.tf_enabled) enabled = changes.tf_enabled.newValue;
  if (changes.tf_endpoint) endpoint = changes.tf_endpoint.newValue;
});

// Context menu
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'taste-share',
    title: 'Share with my agents',
    contexts: ['page', 'selection', 'link', 'image']
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'taste-share') {
    const signal = {
      url: info.pageUrl || tab.url,
      title: tab.title || '',
      description: '',
      action: 'manual',
      platform: 'web',
      timestamp: new Date().toISOString(),
      highlight_text: info.selectionText || '',
      link_url: info.linkUrl || ''
    };
    bufferSignal(signal);
  }
});

// Receive signals from content scripts
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'taste_signal' && enabled) {
    bufferSignal(msg.signal);
  }
});

function bufferSignal(signal) {
  // Dedup: merge if same URL within 5 min
  const existing = signalBuffer.find(s =>
    s.url === signal.url &&
    s.action === signal.action &&
    (Date.now() - new Date(s.timestamp).getTime()) < DEDUP_WINDOW_MS
  );

  if (existing && signal.action === 'dwell') {
    existing.dwell_seconds = Math.max(existing.dwell_seconds || 0, signal.dwell_seconds || 0);
    return;
  }

  if (!existing) {
    signalBuffer.push(signal);
    updateStats(signal);
  }
}

function updateStats(signal) {
  const today = new Date().toISOString().slice(0, 10);
  chrome.storage.local.get(['tf_stats'], (r) => {
    const stats = r.tf_stats || {};
    if (!stats[today]) stats[today] = { pages: 0, signals: 0, actions: 0, categories: {} };
    const d = stats[today];
    d.signals++;
    if (signal.action === 'dwell') d.pages++;
    if (['like', 'save', 'bookmark', 'retweet', 'cart', 'manual', 'subscribe'].includes(signal.action)) d.actions++;
    // Tag categories
    const tags = autoTag(signal);
    tags.forEach(t => { d.categories[t] = (d.categories[t] || 0) + 1; });
    chrome.storage.local.set({ tf_stats: stats });
  });
}

function autoTag(signal) {
  const text = `${signal.url} ${signal.title} ${signal.description}`.toLowerCase();
  const tags = [];
  const rules = [
    ['crypto', /crypto|bitcoin|btc|eth|defi|nft|solana|token|blockchain|trading/],
    ['tech', /tech|software|startup|programming|developer|engineer/],
    ['ai', /\bai\b|artificial intelligence|machine learning|llm|gpt|claude|openai|neural/],
    ['coding', /github|stackoverflow|code|programming|javascript|python|rust|typescript/],
    ['design', /design|figma|ui\/ux|dribbble|behance|typography/],
    ['music', /music|spotify|soundcloud|album|playlist|song/],
    ['sports', /sports|nba|nfl|mlb|soccer|football|basketball|espn/],
    ['news', /news|reuters|bloomberg|cnn|bbc|nytimes|wsj/],
    ['shopping', /amazon|ebay|shop|buy|price|deal|product|cart/],
    ['social', /twitter|x\.com|linkedin|reddit|instagram|tiktok|facebook/],
  ];
  for (const [tag, re] of rules) {
    if (re.test(text)) tags.push(tag);
  }
  return tags.length ? tags : ['other'];
}

// Batch flush
async function flushSignals() {
  if (signalBuffer.length === 0) return;
  const batch = signalBuffer.splice(0);

  // Tag each signal
  const tagged = batch.map(s => ({ ...s, tags: autoTag(s) }));

  // Save to local storage as backup
  chrome.storage.local.get(['tf_buffer'], (r) => {
    const buf = r.tf_buffer || [];
    buf.push(...tagged);
    // Keep only last 1000
    chrome.storage.local.set({ tf_buffer: buf.slice(-1000) });
  });

  // POST to endpoint
  try {
    await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(tagged)
    });
  } catch (e) {
    // Offline — signals are in storage buffer
  }
}

// Use alarms for reliable batching
chrome.alarms.create('taste-flush', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'taste-flush') flushSignals();
});

// Also flush on a regular interval for responsiveness
setInterval(flushSignals, BATCH_INTERVAL_MS);
