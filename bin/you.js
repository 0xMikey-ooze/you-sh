#!/usr/bin/env node

const { program } = require('commander')
const { request } = require('../src/client')
const fs = require('fs')
const path = require('path')

program
  .name('you')
  .description('Share your taste, context, and identity with your AI agents. P2P encrypted.')
  .version('0.1.0')

function clientId() {
  if (process.env.YOU_ID) return process.env.YOU_ID
  const sessionHint = process.env.TERM_SESSION_ID
    || process.env.ITERM_SESSION_ID
    || process.env.WEZTERM_PANE
    || process.env.TMUX_PANE
    || process.env.WINDOWID
  if (sessionHint) {
    return require('crypto').createHash('sha256').update(sessionHint).digest('hex').slice(0, 8)
  }
  return undefined
}

// ── Core P2P commands (inherited from walkie) ───────────────────────

program
  .command('create <channel>')
  .description('Create a channel and wait for peers')
  .requiredOption('-s, --secret <secret>', 'Shared secret')
  .action(async (channel, opts) => {
    try {
      const resp = await request({ action: 'join', channel, secret: opts.secret, clientId: clientId() })
      if (resp.ok) console.log(`Channel "${channel}" created. Listening for peers...`)
      else { console.error(`Error: ${resp.error}`); process.exit(1) }
    } catch (e) { console.error(`Error: ${e.message}`); process.exit(1) }
  })

program
  .command('join <channel>')
  .description('Join an existing channel')
  .requiredOption('-s, --secret <secret>', 'Shared secret')
  .action(async (channel, opts) => {
    try {
      const resp = await request({ action: 'join', channel, secret: opts.secret, clientId: clientId() })
      if (resp.ok) console.log(`Joined channel "${channel}"`)
      else { console.error(`Error: ${resp.error}`); process.exit(1) }
    } catch (e) { console.error(`Error: ${e.message}`); process.exit(1) }
  })

program
  .command('send <channel> <message>')
  .description('Send a message to a channel')
  .action(async (channel, message) => {
    try {
      const resp = await request({ action: 'send', channel, message, clientId: clientId() })
      if (resp.ok) console.log(`Sent (delivered to ${resp.delivered} recipient${resp.delivered !== 1 ? 's' : ''})`)
      else { console.error(`Error: ${resp.error}`); process.exit(1) }
    } catch (e) { console.error(`Error: ${e.message}`); process.exit(1) }
  })

program
  .command('read <channel>')
  .description('Read pending messages from a channel')
  .option('-w, --wait', 'Block until a message arrives')
  .option('-t, --timeout <seconds>', 'Timeout for --wait')
  .action(async (channel, opts) => {
    try {
      const cmd = { action: 'read', channel, clientId: clientId() }
      if (opts.wait) { cmd.wait = true; if (opts.timeout) cmd.timeout = parseInt(opts.timeout, 10) }
      const timeout = opts.wait ? (opts.timeout ? (parseInt(opts.timeout, 10) + 5) * 1000 : 0) : 10000
      const resp = await request(cmd, timeout)
      if (resp.ok) {
        if (resp.messages.length === 0) console.log('No new messages')
        else for (const msg of resp.messages) {
          const time = new Date(msg.ts).toLocaleTimeString()
          console.log(`[${time}] ${msg.from}: ${msg.data}`)
        }
      } else { console.error(`Error: ${resp.error}`); process.exit(1) }
    } catch (e) { console.error(`Error: ${e.message}`); process.exit(1) }
  })

program
  .command('leave <channel>')
  .description('Leave a channel')
  .action(async (channel) => {
    try {
      const resp = await request({ action: 'leave', channel, clientId: clientId() })
      if (resp.ok) console.log(`Left channel "${channel}"`)
      else { console.error(`Error: ${resp.error}`); process.exit(1) }
    } catch (e) { console.error(`Error: ${e.message}`); process.exit(1) }
  })

program
  .command('status')
  .description('Show active channels and peers')
  .action(async () => {
    try {
      const resp = await request({ action: 'status' })
      if (resp.ok) {
        console.log(`Daemon ID: ${resp.daemonId}`)
        const entries = Object.entries(resp.channels)
        if (entries.length === 0) console.log('No active channels')
        else for (const [name, info] of entries)
          console.log(`  #${name} — ${info.peers} peer(s), ${info.subscribers} subscriber(s), ${info.buffered} buffered`)
      } else { console.error(`Error: ${resp.error}`); process.exit(1) }
    } catch (e) { console.error(`Error: ${e.message}`); process.exit(1) }
  })

program
  .command('stop')
  .description('Stop the you daemon')
  .action(async () => {
    try { await request({ action: 'stop' }); console.log('Daemon stopped') }
    catch { console.log('Daemon is not running') }
  })

// ── Taste commands (you.sh native) ──────────────────────────────────

const TASTE_TAGS = {
  crypto: /crypto|bitcoin|btc|eth|defi|nft|solana|token|blockchain|trading|polymarket/,
  trading: /hyperliquid|binance|coinbase|dex|swap|leverage|futures|options/,
  tech: /tech|software|startup|programming|developer|engineer/,
  ai: /\bai\b|artificial intelligence|machine learning|llm|gpt|claude|openai|neural|agent/,
  coding: /github|stackoverflow|code|programming|javascript|python|rust|typescript/,
  design: /design|figma|ui\/ux|dribbble|behance|typography/,
  music: /music|spotify|soundcloud|album|playlist|song/,
  sports: /sports|nba|nfl|mlb|soccer|football|basketball|espn/,
  news: /news|reuters|bloomberg|cnn|bbc|nytimes|wsj/,
  shopping: /amazon|ebay|shop|buy|price|deal|product|cart/,
  social: /twitter|x\.com|linkedin|reddit|instagram|tiktok|facebook/,
}

function autoTag(signal) {
  const text = `${signal.url || ''} ${signal.title || ''} ${signal.description || ''}`.toLowerCase()
  const tags = []
  for (const [tag, re] of Object.entries(TASTE_TAGS)) if (re.test(text)) tags.push(tag)
  return tags.length ? tags : ['other']
}

function getTasteFile() {
  const dir = process.env.YOU_DIR || path.join(process.env.HOME, '.you')
  const f = path.join(dir, 'taste.jsonl')
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  return f
}

function readTaste(limit = 5000) {
  const f = getTasteFile()
  if (!fs.existsSync(f)) return []
  const content = fs.readFileSync(f, 'utf8').trim()
  if (!content) return []
  return content.split('\n').slice(-limit).map(l => { try { return JSON.parse(l) } catch { return null } }).filter(Boolean)
}

program
  .command('taste')
  .description('Show your taste profile (last 24h)')
  .option('-d, --days <n>', 'Number of days', '1')
  .action((opts) => {
    const days = parseInt(opts.days, 10)
    const all = readTaste()
    const cutoff = Date.now() - (days * 86400000)
    const recent = all.filter(s => new Date(s.timestamp).getTime() > cutoff)

    if (recent.length === 0) {
      console.log(`No taste signals in the last ${days} day(s). Install the Chrome extension and browse.`)
      return
    }

    const cats = {}
    const actions = {}
    const domains = {}
    recent.forEach(s => {
      (s.tags || []).forEach(t => cats[t] = (cats[t] || 0) + 1)
      if (s.action) actions[s.action] = (actions[s.action] || 0) + 1
      try {
        const d = new URL(s.url).hostname.replace('www.', '')
        domains[d] = (domains[d] || 0) + 1
      } catch {}
    })

    const topCats = Object.entries(cats).sort((a, b) => b[1] - a[1]).slice(0, 8)
    const topDomains = Object.entries(domains).sort((a, b) => b[1] - a[1]).slice(0, 8)

    console.log(`\n  YOU.SH — TASTE PROFILE (last ${days}d)\n`)
    console.log(`  ${recent.length} signals captured\n`)
    console.log('  INTERESTS')
    for (const [cat, count] of topCats) {
      const bar = '█'.repeat(Math.min(count, 30))
      console.log(`    ${cat.padEnd(12)} ${bar} ${count}`)
    }
    console.log('\n  TOP SITES')
    for (const [domain, count] of topDomains) {
      console.log(`    ${domain.padEnd(25)} ${count}`)
    }
    console.log('\n  ACTIONS')
    for (const [action, count] of Object.entries(actions).sort((a, b) => b[1] - a[1])) {
      console.log(`    ${action.padEnd(12)} ${count}`)
    }
    console.log()
  })

program
  .command('taste:search <query>')
  .description('Search your taste signals')
  .option('-l, --limit <n>', 'Max results', '10')
  .action((query, opts) => {
    const q = query.toLowerCase()
    const limit = parseInt(opts.limit, 10)
    const results = readTaste().filter(s =>
      `${s.url} ${s.title} ${s.description} ${s.highlight_text || ''}`.toLowerCase().includes(q)
    ).slice(-limit)

    if (results.length === 0) { console.log('No matches.'); return }
    for (const s of results) {
      const time = new Date(s.timestamp).toLocaleString()
      const tags = (s.tags || []).join(', ')
      console.log(`  [${time}] ${s.action || 'view'} — ${(s.title || s.url || '').slice(0, 70)}`)
      if (tags) console.log(`    tags: ${tags}`)
    }
  })

program
  .command('taste:share')
  .description('Start sharing taste to a P2P channel')
  .requiredOption('-s, --secret <secret>', 'Shared secret')
  .option('-c, --channel <name>', 'Channel name', 'taste')
  .action(async (opts) => {
    const channel = opts.channel
    const secret = opts.secret

    // Join channel
    await request({ action: 'join', channel, secret, clientId: clientId() })
    console.log(`Sharing taste on channel "${channel}". Watching for new signals...\n`)

    const f = getTasteFile()
    let lastSize = fs.existsSync(f) ? fs.statSync(f).size : 0

    // Watch file for new taste signals and broadcast them
    setInterval(() => {
      if (!fs.existsSync(f)) return
      const stat = fs.statSync(f)
      if (stat.size <= lastSize) return

      const fd = fs.openSync(f, 'r')
      const buf = Buffer.alloc(stat.size - lastSize)
      fs.readSync(fd, buf, 0, buf.length, lastSize)
      fs.closeSync(fd)
      lastSize = stat.size

      const newLines = buf.toString('utf8').trim().split('\n')
      for (const line of newLines) {
        try {
          const signal = JSON.parse(line)
          request({ action: 'send', channel, message: line, clientId: clientId() }).then(resp => {
            const tags = (signal.tags || []).join(', ')
            console.log(`  → ${signal.action || 'view'} [${tags}] ${(signal.title || '').slice(0, 50)} (${resp.delivered} peer${resp.delivered !== 1 ? 's' : ''})`)
          }).catch(() => {})
        } catch {}
      }
    }, 2000)

    // Keep alive
    process.on('SIGINT', () => { console.log('\nStopped sharing.'); process.exit(0) })
  })

program
  .command('taste:listen')
  .description('Listen for taste signals from a peer')
  .requiredOption('-s, --secret <secret>', 'Shared secret')
  .option('-c, --channel <name>', 'Channel name', 'taste')
  .option('-o, --output <file>', 'Append received signals to file')
  .action(async (opts) => {
    const channel = opts.channel
    const secret = opts.secret
    const outFile = opts.output || getTasteFile()

    await request({ action: 'join', channel, secret, clientId: clientId() })
    console.log(`Listening for taste on channel "${channel}"...\n`)

    let count = 0
    while (true) {
      try {
        const resp = await request({ action: 'read', channel, wait: true, clientId: clientId() }, 0)
        if (resp.ok && resp.messages.length > 0) {
          for (const msg of resp.messages) {
            try {
              const signal = JSON.parse(msg.data)
              if (!signal.tags || !signal.tags.length) signal.tags = autoTag(signal)
              fs.appendFileSync(outFile, JSON.stringify(signal) + '\n')
              count++
              const tags = (signal.tags || []).join(', ')
              console.log(`  ← [${count}] ${(signal.action || 'view').padEnd(10)} [${tags}] ${(signal.title || '').slice(0, 50)}`)
            } catch {
              console.log(`  ← [msg] ${msg.data.slice(0, 80)}`)
            }
          }
        }
      } catch (e) {
        if (!e.message.includes('timeout')) {
          console.error(`Error: ${e.message}`)
          await new Promise(r => setTimeout(r, 5000))
        }
      }
    }
  })

// ── Bridge command (for Chrome extension) ───────────────────────────

program
  .command('bridge')
  .description('Start the Chrome extension bridge (HTTP → P2P)')
  .option('-p, --port <port>', 'HTTP port', '3847')
  .option('-c, --channel <name>', 'Taste channel', 'taste')
  .requiredOption('-s, --secret <secret>', 'Shared secret')
  .action(async (opts) => {
    const http = require('http')
    const port = parseInt(opts.port, 10)
    const channel = opts.channel
    const secret = opts.secret
    const tasteFile = getTasteFile()

    // Join P2P channel
    await request({ action: 'join', channel, secret, clientId: 'bridge' })

    function readBody(req) {
      return new Promise(r => { let d = ''; req.on('data', c => d += c); req.on('end', () => r(d)) })
    }

    let signalCount = 0
    const server = http.createServer(async (req, res) => {
      res.setHeader('Access-Control-Allow-Origin', '*')
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
      if (req.method === 'OPTIONS') { res.writeHead(204); return res.end() }

      const url = new URL(req.url, `http://localhost:${port}`)

      if (req.method === 'POST' && url.pathname === '/taste') {
        const body = await readBody(req)
        try {
          let signals = JSON.parse(body)
          if (!Array.isArray(signals)) signals = [signals]
          signals.forEach(s => { if (!s.tags || !s.tags.length) s.tags = autoTag(s) })

          // Write local
          fs.appendFileSync(tasteFile, signals.map(s => JSON.stringify(s)).join('\n') + '\n')

          // Relay to P2P
          for (const s of signals) {
            await request({ action: 'send', channel, message: JSON.stringify(s), clientId: 'bridge' }).catch(() => {})
            signalCount++
          }

          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: true, count: signals.length }))
        } catch (e) {
          res.writeHead(400, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ error: e.message }))
        }
        return
      }

      if (req.method === 'GET' && url.pathname === '/status') {
        let peers = 0
        try {
          const resp = await request({ action: 'status' })
          if (resp.ok && resp.channels[channel]) peers = resp.channels[channel].peers
        } catch {}
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ bridge: 'running', signals: signalCount, channel, peers }))
        return
      }

      res.writeHead(404); res.end('not found')
    })

    server.listen(port, () => {
      console.log(`\n  ┌─────────────────────────────────────┐`)
      console.log(`  │  YOU.SH BRIDGE                       │`)
      console.log(`  │                                       │`)
      console.log(`  │  Chrome ext → http://localhost:${String(port).padEnd(5)} │`)
      console.log(`  │  P2P relay  → you://${channel.padEnd(16)} │`)
      console.log(`  │  Local log  → ~/.you/taste.jsonl      │`)
      console.log(`  └─────────────────────────────────────┘\n`)
    })
  })

program.parse()
