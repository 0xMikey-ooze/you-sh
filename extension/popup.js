const toggle = document.getElementById('toggle');
const dot = document.getElementById('dot');
const statusText = document.getElementById('status-text');
const endpointInput = document.getElementById('endpoint');
const clearBtn = document.getElementById('clear');

function updateUI(on) {
  statusText.textContent = on ? 'ON' : 'OFF';
  dot.className = on ? 'green-dot' : 'green-dot red-dot';
  toggle.checked = on;
}

chrome.storage.local.get(['tf_enabled', 'tf_endpoint', 'tf_stats'], (r) => {
  const on = r.tf_enabled !== false;
  updateUI(on);
  endpointInput.value = r.tf_endpoint || 'http://localhost:3847/taste';
  loadStats(r.tf_stats);
});

toggle.addEventListener('change', () => {
  const on = toggle.checked;
  chrome.storage.local.set({ tf_enabled: on });
  updateUI(on);
});

endpointInput.addEventListener('change', () => {
  chrome.storage.local.set({ tf_endpoint: endpointInput.value.trim() });
});

clearBtn.addEventListener('click', () => {
  const today = new Date().toISOString().slice(0, 10);
  chrome.storage.local.get(['tf_stats'], (r) => {
    const stats = r.tf_stats || {};
    delete stats[today];
    chrome.storage.local.set({ tf_stats: stats, tf_buffer: [] });
    loadStats(stats);
  });
});

function loadStats(stats) {
  const today = new Date().toISOString().slice(0, 10);
  const d = (stats || {})[today] || { pages: 0, signals: 0, actions: 0, categories: {} };
  document.getElementById('s-signals').textContent = d.signals;
  document.getElementById('s-pages').textContent = d.pages;
  document.getElementById('s-actions').textContent = d.actions;

  const cats = document.getElementById('cats');
  const sorted = Object.entries(d.categories || {}).sort((a, b) => b[1] - a[1]).slice(0, 3);
  cats.innerHTML = sorted.map(([k, v]) => `<span class="cat-tag">${k} (${v})</span>`).join('');
}
