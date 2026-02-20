# you.sh

**Your AI agents know what you tell them. you.sh knows what you don't.**

P2P encrypted protocol that shares your taste, context, and identity with your AI agents. Chrome extension captures your digital life — likes, saves, browsing, highlights — and streams it over Hyperswarm DHT. No cloud. No server. Just you and your agents.

Forked from [walkie.sh](https://walkie.sh) by [@vikasprogrammer](https://github.com/vikasprogrammer).

## How It Works

```
┌──────────────┐    localhost    ┌──────────────┐    P2P encrypted    ┌──────────────┐
│   Chrome      │ ──POST:3847──→ │  you bridge   │ ───Hyperswarm───→  │   Your Agent  │
│   Extension   │                │               │   Noise protocol   │               │
│               │                │  auto-tags    │                    │  taste:listen │
│ • what you    │                │  stores local │                    │  → taste.jsonl│
│   look at     │                │  relays P2P   │                    │  → queryable  │
│ • what you    │                └──────────────┘                    └──────────────┘
│   like/save   │
│ • what you    │                Your machine                         Any machine
│   highlight   │                                                     with your agents
└──────────────┘
```

## Install

```bash
npm install -g you-sh
```

## Quick Start

### 1. Start the bridge
```bash
you bridge -s "my-secret"
```

### 2. Load the Chrome extension
1. `chrome://extensions` → Developer mode → ON
2. "Load unpacked" → select the `extension/` folder
3. Click the you.sh icon → toggle ON

### 3. On your agent's machine
```bash
you taste:listen -s "my-secret"
```

That's it. Browse normally. Your agents now know your taste.

## Commands

### Taste

| Command | Description |
|---------|-------------|
| `you taste` | Show your taste profile (interests, top sites, actions) |
| `you taste --days 7` | Show taste profile for last 7 days |
| `you taste:search <query>` | Search your taste signals |
| `you taste:share -s <secret>` | Share your taste over P2P |
| `you taste:listen -s <secret>` | Listen for taste from a peer |
| `you bridge -s <secret>` | Chrome extension → P2P bridge |

### P2P (inherited from walkie.sh)

| Command | Description |
|---------|-------------|
| `you create <channel> -s <secret>` | Create a P2P channel |
| `you join <channel> -s <secret>` | Join a channel |
| `you send <channel> <msg>` | Send a message |
| `you read <channel> [--wait]` | Read messages |
| `you leave <channel>` | Leave a channel |
| `you status` | Show channels and peers |

## Signals Captured

| Platform | Actions |
|----------|---------|
| All sites | Dwell time (>10s), text highlights, manual share |
| X/Twitter | Likes, retweets, bookmarks |
| LinkedIn | Reactions, saves |
| Reddit | Upvotes, saves |
| YouTube | Likes, subscribes, watch time |
| Amazon | Add to cart, wishlist |

## Auto-Tags

Signals are categorized: `crypto`, `trading`, `tech`, `ai`, `coding`, `design`, `music`, `sports`, `news`, `shopping`, `social`

## For Agents

```js
// Read taste from the JSONL file your agents have access to
const fs = require('fs');
const taste = fs.readFileSync(`${process.env.HOME}/.you/taste.jsonl`, 'utf8')
  .trim().split('\n').map(JSON.parse);

// What's the human into?
const last24h = taste.filter(s => Date.now() - new Date(s.timestamp) < 86400000);
const interests = {};
last24h.forEach(s => (s.tags || []).forEach(t => interests[t] = (interests[t] || 0) + 1));
console.log(interests);
// { crypto: 23, ai: 18, coding: 12, trading: 8, ... }
```

## Privacy

- **All data stays on your machine(s)**
- P2P encrypted via Noise protocol (Hyperswarm DHT)
- No cloud, no analytics, no third parties
- Only captures pages you engage with (>10s dwell time)
- One-click kill switch in Chrome extension
- Shared secret = shared access. Don't share your secret.

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `YOU_DIR` | `~/.you` | Data directory |
| `YOU_ID` | auto | Agent/client ID |

## License

MIT — forked from [walkie.sh](https://github.com/vikasprogrammer/walkie) by vikasprogrammer
