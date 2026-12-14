import { createClient } from '@supabase/supabase-js';
import './style.css';
import { megaphone, bubbles, avatar } from './pixel.js';
import { SUPABASE_URL, SUPABASE_KEY, PIT_CA } from './config.js';

const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'pit-auth' },
});
const API = SUPABASE_URL + '/functions/v1/api/';
const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const $ = (s, r = document) => r.querySelector(s);

// ---------- small helpers ----------
function load(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } }
function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } }
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function short(m) { return m ? m.slice(0, 4) + '…' + m.slice(-4) : ''; }
function usd(n) {
  if (!n && n !== 0) return '—';
  if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
  if (n >= 1e3) return '$' + (n / 1e3).toFixed(n >= 1e5 ? 0 : 1) + 'K';
  return '$' + Math.round(n);
}
function mult(x) { return !x || !isFinite(x) ? '—' : (x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x.toFixed(2)) + 'x'; }
function hm(t) { const d = new Date(t); return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }
function ago(t) {
  const s = Math.max(0, (Date.now() - new Date(t).getTime()) / 1000);
  if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago'; return Math.floor(s / 86400) + 'd ago';
}
function setHTML(el, html) { if (!el || el.__h === html) return false; el.innerHTML = html; el.__h = html; return true; }
let toastTimer;
function toast(text, bad = false) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
  t.className = 'toast' + (bad ? ' bad' : ''); t.textContent = text; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3800);
}
function heat(n) { return n >= 100 ? 5 : n >= 40 ? 4 : n >= 15 ? 3 : n >= 5 ? 2 : n >= 1 ? 1 : 0; }
const segs = (k, cls = 'segs') => `<span class="${cls}">${[0, 1, 2, 3, 4].map(i => `<i class="${i < k ? 'on' : ''}"></i>`).join('')}</span>`;
const ICON = {
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 5h16v11H8l-4 4z"/></svg>',
  pits: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/></svg>',
  match: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="8" cy="9" r="3"/><circle cx="16" cy="9" r="3"/><path d="M3 19c1-3 3-4 5-4s4 1 5 4M11 19c1-3 3-4 5-4s4 1 5 4"/></svg>',
  bars: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7M12 17h.01"/></svg>',
  fire: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-6 0 2 1 3 2 3 0-3-1-6 1-9z"/></svg>',
  dot: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="5"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z"/><path d="m9 12 2 2 4-4"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M12 5v14M5 12h14"/></svg>',
  bars6: '<svg viewBox="0 0 46 26" shape-rendering="crispEdges" aria-hidden="true"><g fill="currentColor"><rect x="2" y="10" width="4" height="6"/><rect x="9" y="6" width="4" height="14"/><rect x="16" y="2" width="4" height="22"/><rect x="23" y="8" width="4" height="10"/><rect x="30" y="4" width="4" height="18"/><rect x="37" y="10" width="4" height="6"/></g></svg>',
};

// ---------- state ----------
const S = {
  session: null, me: null, view: 'home', room: 'floor',
  live: { total: 0, rooms: [] }, stats: {}, hot: [], trend: [],
  coins: new Map(), msgs: [], channel: null,
  recent: load('pit-recent', []), blocked: new Set(load('pit-blocked', [])),
  match: { status: 'idle', mode: 'any', modeTouched: false, data: null, channel: null, poll: null, msgs: [], ended: false },
  board: null, nameDraft: '',
};
const myId = () => S.session?.user?.id || null;
const roomCount = (room) => (S.live.rooms.find(r => r.room === room) || {}).n || 0;

// ---------- api ----------
async function api(action, body, method) {
  const m = method || (body ? 'POST' : 'GET');
  const token = S.session?.access_token;
  const qs = m === 'GET' && body ? '?' + new URLSearchParams(body) : '';
  const r = await fetch(API + action + qs, {
    method: m,
    headers: { 'content-type': 'application/json', apikey: SUPABASE_KEY, ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: m === 'GET' ? undefined : JSON.stringify(body || {}),
  });
  let j = {}; try { j = await r.json(); } catch { /* empty */ }
  if (!r.ok) throw Object.assign(new Error(j.error || 'Something went wrong. Try again.'), { status: r.status });
  return j;
}

// ---------- coins ----------
function pickPair(pairs, mint) {
  const own = (Array.isArray(pairs) ? pairs : []).filter(p => p?.baseToken?.address === mint);
  own.sort((a, b) => ((b.volume?.h24 || 0) - (a.volume?.h24 || 0)) || ((b.liquidity?.usd || 0) - (a.liquidity?.usd || 0)));
  return own[0] || null;
}
async function loadCoins(mints, force = false) {
  const need = [...new Set(mints)].filter(m => MINT_RE.test(m) && (force || !S.coins.has(m) || Date.now() - S.coins.get(m).ts > 30000));
  for (let i = 0; i < need.length; i += 30) {
    const chunk = need.slice(i, i + 30);
    let pairs = [];
    try { const r = await fetch('https://api.dexscreener.com/tokens/v1/solana/' + chunk.join(',')); if (r.ok) pairs = await r.json(); } catch { /* offline */ }
    for (const m of chunk) {
      const p = pickPair(pairs, m);
      if (p) {
        const prev = S.coins.get(m) || {};
        S.coins.set(m, {
          ...prev, symbol: p.baseToken.symbol, name: p.baseToken.name, image: p.info?.imageUrl || prev.image || null,
          mcap: Number(p.marketCap ?? p.fdv) || null, ch5m: p.priceChange?.m5 ?? null, ch1h: p.priceChange?.h1 ?? null, ch24h: p.priceChange?.h24 ?? null,
          trades1h: (p.txns?.h1?.buys || 0) + (p.txns?.h1?.sells || 0), vol1h: p.volume?.h1 ?? null, missing: false, ts: Date.now(),
        });
      } else {
        const prev = S.coins.get(m);
        S.coins.set(m, { ...(prev || {}), ts: Date.now(), missing: !prev?.symbol });
      }
    }
  }
  // brand-new pump.fun coins are not on dexscreener yet: ask the server once
  for (const m of need.filter(x => S.coins.get(x)?.missing).slice(0, 3)) {
    try { const { coin } = await api('coin', { mint: m }, 'GET'); if (coin) S.coins.set(m, { ...coin, ch1h: null, ts: Date.now() }); } catch { /* ignore */ }
  }
}
function coinMark(m, cls = '') {
  const c = S.coins.get(m) || {};
  if (m === PIT_CA) return `<span class="c pitc ${cls}">${megaphone()}</span>`;
  const label = (c.symbol || '?')[0]?.toUpperCase() || '?';
  if (c.image && /^https:\/\//.test(c.image)) return `<span class="c ${cls}"><img src="${esc(c.image)}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>`;
  return `<span class="c ${cls}">${esc(label)}</span>`;
}
function sym(m) { const c = S.coins.get(m); return m === PIT_CA ? '$PIT' : c?.symbol ? '$' + c.symbol : short(m); }
function pct(v, digits = 1) { return v == null || !isFinite(v) ? '' : (v >= 0 ? '+' : '') + Number(v).toFixed(Math.abs(v) >= 1000 ? 0 : digits) + '%'; }
const dir = (v) => (v == null ? '' : v >= 0 ? 'up' : 'down');
const nf = (n) => Number(n || 0).toLocaleString('en-US');

// ---------- trending on Solana (real market data, refreshed every minute) ----------
const GT_URL = 'https://api.geckoterminal.com/api/v2/networks/solana/trending_pools?include=base_token&duration=1h';
const SKIP_BASE = new Set(['So11111111111111111111111111111111111111112', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB']);
const numOr = (v) => (v === null || v === undefined || v === '' || !isFinite(Number(v)) ? null : Number(v));
function mapTrending(j) {
  const toks = new Map((j?.included || []).filter(x => x?.type === 'token').map(x => [x.id, x.attributes || {}]));
  const out = []; const seen = new Set();
  for (const p of j?.data || []) {
    const a = p?.attributes || {};
    const tid = p?.relationships?.base_token?.data?.id || '';
    const mint = String(tid).replace(/^solana_/, '');
    if (!MINT_RE.test(mint) || seen.has(mint) || SKIP_BASE.has(mint) || mint === PIT_CA) continue;
    const t = toks.get(tid) || {};
    const mcap = Number(a.market_cap_usd ?? a.fdv_usd) || 0;
    if (mcap < 5000 || mcap > 50e6 || /prestock|xstock/i.test(String(t.name || ''))) continue;
    const tx = a.transactions || {}; const pc = a.price_change_percentage || {};
    const img = typeof t.image_url === 'string' && /^https:\/\//.test(t.image_url) && !/missing/.test(t.image_url) ? t.image_url : null;
    if ((tx.h1?.buys || 0) + (tx.h1?.sells || 0) < 30) continue;
    seen.add(mint);
    out.push({
      mint, symbol: t.symbol || String(a.name || '').split(' / ')[0], name: t.name || '', image: img, mcap,
      ch5m: numOr(pc.m5), ch1h: numOr(pc.h1), ch24h: numOr(pc.h24),
      trades1h: (tx.h1?.buys || 0) + (tx.h1?.sells || 0), traders1h: numOr(tx.h1?.unique_traders), vol1h: numOr(a.volume_usd?.h1),
    });
  }
  return out.slice(0, 16);
}
async function loadTrend() {
  if (document.hidden && S.trend.length) return;
  let coins = null;
  try { const r = await fetch(GT_URL, { headers: { accept: 'application/json' } }); if (r.ok) coins = mapTrending(await r.json()); } catch { /* try our server */ }
  if (!coins?.length) { try { coins = (await api('trending', null, 'GET')).coins; } catch { /* keep the last list */ } }
  if (!coins?.length) return;
  S.trend = coins.map(c => ({ ...c, mint: String(c.mint) })).filter(c => MINT_RE.test(c.mint) && c.mint !== PIT_CA);
  for (const c of S.trend) {
    const prev = S.coins.get(c.mint) || {};
    const fresh = prev.ts && Date.now() - prev.ts < 20000 && prev.symbol;
    S.coins.set(c.mint, fresh ? { ...prev, traders1h: c.traders1h } : { ...prev, ...c, ts: Date.now() });
  }
  renderTape(); renderBanner(); renderPits(); renderMatch(); renderBoard(S.view === 'callers');
  if (!inDM() && S.msgs.length < 5 && (S.view === 'home' || S.view === 'pit')) renderFeed(false);
}
const hottest = () => [...S.trend].filter(t => t.traders1h != null).sort((a, b) => (b.traders1h || 0) - (a.traders1h || 0))[0] || S.trend[0];

// ---------- text ----------
const TOKEN_RE = /(https?:\/\/[^\s]+|\b(?:[a-z0-9-]+\.)+(?:com|fun|io|so|ai|trade|ag|xyz|dev|fm|gg)\b[^\s]*|\b[1-9A-HJ-NP-Za-km-z]{32,44}\b)/gi;
function rich(text) {
  const s = String(text || ''); let out = ''; let last = 0;
  for (const m of s.matchAll(TOKEN_RE)) {
    out += esc(s.slice(last, m.index));
    const t = m[0];
    if (MINT_RE.test(t)) out += `<button class="ca-link" data-open="${esc(t)}" title="Open the ${esc(t)} pit">${esc(short(t))} pit</button>`;
    else { const href = /^https?:\/\//i.test(t) ? t : 'https://' + t; out += `<a class="ext" href="${esc(href)}" target="_blank" rel="noopener nofollow ugc">${esc(t)}</a>`; }
    last = m.index + t.length;
  }
  return out + esc(s.slice(last));
}

// ---------- layout ----------
function topBar() {
  const v = S.view;
  const cur = (x) => v === x ? 'aria-current="page"' : '';
  return `
  <header class="top">
    <a class="brand" href="/" data-nav="/" aria-label="PIT home">${megaphone()}<b>PIT</b></a>
    <nav class="tabs" aria-label="Main">
      <a class="tab" href="/" data-nav="/" ${v === 'home' || v === 'pit' ? 'aria-current="page"' : ''}>${ICON.chat}Floor</a>
      <a class="tab" href="#pits" data-act="focus-ca">${ICON.pits}Pits</a>
      <a class="tab" href="#match" data-act="focus-match">${ICON.match}Match</a>
      <a class="tab" href="/callers" data-nav="/callers" ${cur('callers')}>${ICON.bars}Callers</a>
      <a class="tab" href="/how" data-nav="/how" ${cur('how')}>${ICON.help}How it works</a>
    </nav>
    ${PIT_CA ? `<div class="ca"><b>$PIT CA</b><span class="mono">${short(PIT_CA)}</span><button class="key soft" type="button" data-copy="${PIT_CA}">Copy</button></div>` : ''}
    <div class="top-right">
      ${S.me ? `<button class="me-btn" data-act="badge" title="Your badge"><span class="av">${avatar(S.me.name)}</span><span>${esc(S.me.name)}</span></button>` : ''}
      <button class="key primary" type="button" data-act="focus-ca">${ICON.plus}<span>Open a pit</span></button>
    </div>
  </header>`;
}

function shell() {
  const app = $('#app');
  if (S.view === 'home' || S.view === 'pit') {
    app.innerHTML = topBar() + `
    <div class="tape" id="tape" aria-label="Trending on Solana"></div>
    <main class="grid">
      <section class="panel banner span" id="banner"></section>
      <section class="panel chat" id="chat" aria-label="Chat">
        <div class="ph" id="chatHead"></div>
        <div class="rooms" id="rooms" role="group" aria-label="Rooms"></div>
        <div class="feed" id="feed" aria-live="polite"></div>
        <div class="compose" id="compose"></div>
      </section>
      <aside class="side">
        <section class="panel" id="pits" aria-label="Hot pits"></section>
        <section class="panel match" id="matchCard" aria-label="Match"></section>
      </aside>
      <section class="panel span" id="board" aria-label="Callers board"></section>
    </main>`;
    renderAll();
  } else if (S.view === 'callers') {
    app.innerHTML = topBar() + `<main class="page"><section class="panel" id="board"></section><section class="panel prose" id="lastweek"></section></main>`;
    renderBoard(true);
  } else {
    app.innerHTML = topBar() + `<main class="page">${howHTML()}</main>`;
  }
}
function renderTop() { const h = $('.top'); if (h) h.outerHTML = topBar(); }

// ---------- trending tape ----------
function renderTape() {
  const el = $('#tape'); if (!el) return;
  const list = S.trend.slice(0, 14);
  if (!list.length) { setHTML(el, ''); el.hidden = true; return; }
  el.hidden = false;
  const items = list.map(t => `<button class="tk" data-open="${t.mint}" title="Open the $${esc(t.symbol)} pit">${coinMark(t.mint, 'sm')}$${esc(t.symbol)}<span class="${dir(t.ch1h)}">${pct(t.ch1h)}</span><small>${usd(t.mcap)}</small></button>`).join('');
  setHTML(el, `<div class="tape-in"><div class="tape-l"><i></i><span>Trending on Solana</span></div><div class="tape-v"><div class="tape-track">${items}<span aria-hidden="true" class="tape-dup">${items.replace(/<button /g, '<button tabindex="-1" ')}</span></div></div></div>`);
}

// ---------- banner ----------
const LAUNCH_WEEK = Date.UTC(2026, 11, 14);
function boardWeekNo() { const d = new Date(); const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - ((d.getUTCDay() + 6) % 7) * 864e5; return Math.max(1, Math.round((t - LAUNCH_WEEK) / (7 * 864e5)) + 1); }
function tradeHeat(perMin) { return perMin >= 60 ? 5 : perMin >= 30 ? 4 : perMin >= 12 ? 3 : perMin >= 4 ? 2 : perMin >= 1 ? 1 : 0; }
function renderBanner() {
  const el = $('#banner'); if (!el) return;
  const pc = S.coins.get(PIT_CA) || {};
  const crowded = S.live.rooms.filter(r => MINT_RE.test(r.room) && r.n >= 2);
  let loudHTML;
  if (crowded.length) {
    const loud = crowded[0];
    const hotMsgs = S.hot.find(h => h.room === loud.room)?.msgs || 0;
    loudHTML = `<h3>Loudest pit right now</h3>
      <div class="who" data-open="${loud.room}">${coinMark(loud.room)}<div><b>${esc(sym(loud.room))}</b> <span>${loud.n} inside</span></div></div>
      ${segs(heat(loud.n))}
      <small><span><b>${Math.round(hotMsgs / 30 * 10) / 10}</b> msgs a minute</span><span>Heat ${heat(loud.n)}/5</span></small>`;
  } else if (hottest()) {
    const t = hottest(); const c = S.coins.get(t.mint) || t;
    const perMin = Math.round((t.trades1h || 0) / 60);
    loudHTML = `<h3>Hottest chart on Solana</h3>
      <div class="who" data-open="${t.mint}" title="Open its pit">${coinMark(t.mint)}<div><b>$${esc(t.symbol)}</b> <span>${t.traders1h != null ? nf(t.traders1h) + ' traders this hour' : usd(c.mcap) + ' mcap'}</span></div></div>
      ${segs(tradeHeat(perMin))}
      <small><span><b>${nf(perMin)}</b> trades a minute</span><span class="${dir(c.ch1h)}" style="font-weight:800">${pct(c.ch1h)} 1h</span></small>`;
  } else {
    loudHTML = `<h3>Loudest pit right now</h3><p class="muted" style="margin:0">Paste any CA to open its pit.</p>`;
  }
  const v = S.stats.visitors_today || 0;
  const calls = S.stats.calls_week || 0;
  setHTML(el, `
    ${megaphone('mascot', true)}
    <div class="id">
      <h1>$PIT ${ICON.bars6}</h1>
      <div class="row">
        ${pc.mcap ? `<span class="chip"><b>${usd(pc.mcap)}</b> mcap</span>${pc.ch1h != null ? `<span class="chip ${dir(pc.ch1h)}" style="font-weight:800">${pct(pc.ch1h)} 1h</span>` : ''}` : ''}
        ${PIT_CA ? `<button class="chip mono" style="font-weight:500" data-copy="${PIT_CA}" title="Copy CA">${short(PIT_CA)} ${ICON.copy}</button>
        <a class="chip" href="https://pump.fun/coin/${PIT_CA}" target="_blank" rel="noopener">pump.fun</a>
        <a class="chip" href="https://dexscreener.com/solana/${PIT_CA}" target="_blank" rel="noopener">dexscreener</a>` : ''}
      </div>
      <p class="tag">Every coin has a pit. Paste a CA and talk it out with everyone watching the same chart.</p>
    </div>
    <div class="vr"></div>
    <div class="loud">${loudHTML}</div>
    <div class="vr"></div>
    <div class="stats">
      <div class="stat"><h3>${ICON.dot}Online</h3><b>${nf(Math.max(S.live.total || 0, S.session ? 1 : 0))}</b><small>on PIT right now</small></div>
      <div class="stat"><h3>${ICON.chat}Today</h3><b>${nf(Math.max(v, S.live.total || 0, S.session ? 1 : 0))}</b><small>people came by</small></div>
      <div class="stat"><h3>${ICON.bars}Board</h3><b>${calls ? nf(calls) + (calls === 1 ? ' call' : ' calls') : 'Week ' + boardWeekNo()}</b><small>${calls ? 'this week' : 'open now'}, top 3 paid</small></div>
    </div>`);
}

// ---------- chat ----------
function inDM() { return S.match.status === 'matched' && S.match.data; }
function renderChatHead() {
  const el = $('#chatHead'); if (!el) return;
  if (inDM()) {
    const m = S.match.data;
    setHTML(el, `<div class="dmhead"><span class="av" style="width:34px;height:34px">${avatar(m.partner)}</span>
      <h2>You and ${esc(m.partner)}</h2>${m.mint ? `<button class="chip" data-open="${m.mint}">${coinMark(m.mint, 'sm')}${esc(sym(m.mint))}</button>` : '<span class="chip">Anyone</span>'}</div>
      <div class="right"><button class="key small" data-act="next">Next</button><button class="key small" data-act="leave">Leave</button></div>`);
    return;
  }
  if (S.room === 'floor') {
    const n = roomCount('floor');
    setHTML(el, `<h2>${ICON.chat}The Floor</h2><span class="pill-live"><i></i>LIVE</span><div class="right">${n ? n + ' here' : ''}</div>`);
    return;
  }
  const c = S.coins.get(S.room) || {};
  const ch = c.ch1h;
  const n = roomCount(S.room);
  setHTML(el, `<div class="roomhead">${coinMark(S.room, 'lg')}<div>
      <div class="t">${esc(sym(S.room))} pit</div>
      <div class="s">${c.name ? `<span>${esc(c.name)}</span>` : ''}${c.mcap ? `<span>${usd(c.mcap)} mcap</span>` : ''}${ch != null ? `<span class="${dir(ch)}">${pct(ch)} 1h</span>` : ''}
      <a href="https://dexscreener.com/solana/${S.room}" target="_blank" rel="noopener">Chart</a><a href="https://pump.fun/coin/${S.room}" target="_blank" rel="noopener">pump.fun</a><button class="key soft" data-copy="${S.room}">Copy CA</button></div></div></div>
    <div class="right"><span class="pill-live"><i></i>LIVE</span>${n ? n + ' here' : ''}</div>`);
}
function renderRooms() {
  const el = $('#rooms'); if (!el) return;
  if (inDM()) { setHTML(el, '<span class="muted" style="font-size:12px;padding:4px 2px">Private 1-on-1. Nobody else can read this chat.</span>'); return; }
  const list = [{ room: 'floor' }];
  if (PIT_CA) list.push({ room: PIT_CA });
  for (const r of S.recent) if (r !== PIT_CA && !list.some(x => x.room === r)) list.push({ room: r });
  if (S.room !== 'floor' && !list.some(x => x.room === S.room)) list.push({ room: S.room });
  const cnt = (r) => { const n = roomCount(r); return n ? ` <em>${n}</em>` : ''; };
  setHTML(el, list.slice(0, 8).map(({ room }) => room === 'floor'
    ? `<button class="room" aria-pressed="${S.room === 'floor'}" data-nav="/"><span class="c sm" style="background:var(--accent);color:#fff">F</span>Floor${cnt('floor')}</button>`
    : `<button class="room" aria-pressed="${S.room === room}" data-open="${room}">${coinMark(room, 'sm')}${esc(sym(room))}${cnt(room)}</button>`).join('')
    + `<button class="room add" data-act="focus-ca">+ Paste a CA</button>`);
}

function msgHTML(m, dm = false) {
  if (S.blocked.has(m.user_id)) return '';
  const mine = m.user_id === myId();
  const acts = mine ? '' : `<div class="acts"><button data-act="report" data-uid="${m.user_id}" data-mid="${dm ? '' : m.id}">Report</button><button data-act="block" data-uid="${m.user_id}">Block</button></div>`;
  if (m.kind === 'call') {
    const now = S.coins.get(S.room)?.mcap;
    const x = now && m.call_mcap ? now / Number(m.call_mcap) : null;
    return `<div class="msg call"><span class="av">${avatar(m.name)}</span><div><span class="name">${esc(m.name)}</span> <span class="muted">called ${esc(m.call_symbol ? '$' + m.call_symbol : sym(S.room))}</span>
      <div class="slip"><span class="k">Called at</span><span class="v mono">${usd(Number(m.call_mcap))}</span><span class="k">Now</span><span class="v mono">${usd(now)}</span>${x ? `<span class="x ${x >= 0.995 ? 'up' : 'down'}">${mult(x)}</span>` : ''}</div></div><time>${hm(m.created_at)}</time>${acts}</div>`;
  }
  return `<div class="msg ${mine ? 'me' : ''}"><span class="av">${avatar(m.name)}</span><div><span class="name">${esc(m.name)}</span><p>${rich(m.body)}</p></div><time>${hm(m.created_at)}</time>${acts}</div>`;
}
function movingHTML() {
  const list = S.trend.slice(0, 6);
  if (!list.length) return '';
  return `<div class="moving"><div class="moving-h"><b>Moving on Solana right now</b><span>Tap one to open its pit</span></div>
    <div class="tiles">${list.map(t => { const c = S.coins.get(t.mint) || t; return `<button class="tile" data-open="${t.mint}">${coinMark(t.mint)}
      <div><b>$${esc(t.symbol)}</b><small>${usd(c.mcap)}${t.traders1h != null ? ' · ' + nf(t.traders1h) + ' traders/h' : ''}</small></div>
      <span class="pc ${dir(c.ch1h)}">${pct(c.ch1h)}</span></button>`; }).join('')}</div></div>`;
}
function snapHTML(m) {
  const c = S.coins.get(m) || {};
  if (!c.mcap && c.ch1h == null) return '';
  const cell = (k, v, cls = '') => `<div><span>${k}</span><b class="${cls}">${v}</b></div>`;
  return `<div class="snap"><div class="snap-h">${coinMark(m, 'lg')}<div><b>${esc(sym(m))}</b><small>${esc(c.name || '')}</small></div>
      <a class="key small" href="https://dexscreener.com/solana/${m}" target="_blank" rel="noopener">Open chart</a></div>
    <div class="snap-g">
      ${cell('Market cap', usd(c.mcap))}
      ${cell('5m', pct(c.ch5m) || '—', dir(c.ch5m))}
      ${cell('1h', pct(c.ch1h) || '—', dir(c.ch1h))}
      ${cell('24h', pct(c.ch24h) || '—', dir(c.ch24h))}
      ${cell('Trades 1h', c.trades1h != null ? nf(c.trades1h) : '—')}
      ${cell(c.traders1h != null ? 'Traders 1h' : 'Volume 1h', c.traders1h != null ? nf(c.traders1h) : usd(c.vol1h))}
    </div></div>`;
}
function renderFeed(stick = true) {
  const el = $('#feed'); if (!el) return;
  const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  let html = '';
  if (inDM()) {
    html = `<div class="msg sys" style="grid-template-columns:1fr;text-align:center;color:var(--muted);font-size:12px">You're matched with ${esc(S.match.data.partner)}. Never send money or share keys, and nobody from PIT will ever DM you.</div>`;
    html += S.match.msgs.map(m => msgHTML(m, true)).join('');
    if (S.match.ended) html += `<div class="ended">This chat has ended. <button class="key small primary" data-act="next">Find someone new</button></div>`;
  } else {
    const few = S.msgs.length < 5;
    const loading = S.loadingRoom && !S.msgs.length;
    const spinner = '<div class="empty tight"><span class="spin"></span></div>';
    if (S.room === 'floor') {
      const lead = loading || S.msgs.length ? '' : `<div class="empty tight"><b>The floor just opened.</b>${S.me ? 'Say gm' : 'Pick a name below and say gm'}, or jump into a pit that's moving.</div>`;
      html = lead + (few ? movingHTML() : '') + S.msgs.map(m => msgHTML(m)).join('');
    } else {
      const mc = S.coins.get(S.room)?.mcap;
      const lead = loading || S.msgs.length ? '' : `<div class="empty tight"><b>You're first in the ${esc(sym(S.room))} pit.</b>Say something, or hit Call it to lock the market cap${mc ? ' at ' + usd(mc) : ''}.</div>`;
      html = (few ? snapHTML(S.room) : '') + lead + S.msgs.map(m => msgHTML(m)).join('');
    }
    if (loading) html += spinner;
  }
  if (!setHTML(el, html)) return;
  if (!inDM() && !S.msgs.length) { el.scrollTop = 0; return; }
  if (stick || nearBottom) el.scrollTop = el.scrollHeight;
}
function renderCompose() {
  const el = $('#compose'); if (!el) return;
  if (!S.session) {
    el.innerHTML = `<div class="note">${ICON.shield}Connecting to the floor… If this stays, refresh the page.</div>`;
    return;
  }
  if (!S.me) {
    el.innerHTML = `<form class="line" id="joinForm" autocomplete="off">
        <span class="av" id="draftAv">${avatar(S.nameDraft || 'you')}</span>
        <div class="field"><label for="nameIn" class="sr">Pick a name</label><input id="nameIn" maxlength="18" placeholder="Pick a name" value="${esc(S.nameDraft)}"><button class="key primary" type="submit">Join the floor</button></div>
      </form>
      <div class="note">${ICON.shield}No email, password or wallet. Seed phrases and wallet-drain links get blocked before they send.</div>`;
    return;
  }
  const dm = inDM();
  if (dm && S.match.ended) { el.innerHTML = `<div class="note">${ICON.shield}The chat ended. Hit Next to meet someone new.</div>`; return; }
  const coinRoom = !dm && S.room !== 'floor';
  const ph = dm ? `Say something to ${S.match.data.partner}` : S.room === 'floor' ? 'Say something on the floor' : `Say something in the ${sym(S.room)} pit`;
  el.innerHTML = `<form class="line" id="sendForm" autocomplete="off">
      <span class="av" data-act="badge" title="Your badge">${avatar(S.me.name)}</span>
      <div class="field"><label for="msgIn" class="sr">Message</label><input id="msgIn" maxlength="400" placeholder="${esc(ph)}"><button class="key primary" type="submit">Send</button></div>
      ${coinRoom ? '<button class="key dark" type="button" data-act="call">Call it</button>' : ''}
    </form>
    <div class="note">${ICON.shield}${coinRoom ? 'Call it locks the market cap right now. One call per coin per week.' : 'Seed phrases, private keys and unknown links never get sent.'}</div>`;
}

async function loadRoom() {
  S.msgs = []; S.loadingRoom = true;
  renderChatHead(); renderRooms(); renderFeed(); renderCompose();
  if (S.channel) { sb.removeChannel(S.channel); S.channel = null; }
  const room = S.room;
  if (room !== 'floor') loadCoins([room]).then(() => { if (S.room === room) { renderChatHead(); renderRooms(); renderMatch(); renderFeed(false); } });
  const { data } = await sb.from('messages').select('*').eq('room', room).order('created_at', { ascending: false }).limit(120);
  if (S.room !== room) return;
  S.loadingRoom = false;
  S.msgs = (data || []).reverse();
  if (!inDM()) renderFeed();
  S.channel = sb.channel('room:' + room)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `room=eq.${room}` }, (p) => {
      if (S.room !== room) return;
      if (S.msgs.some(x => x.id === p.new.id)) return;
      S.msgs.push(p.new); if (S.msgs.length > 200) S.msgs.shift();
      if (!inDM()) renderFeed(p.new.user_id === myId());
    })
    .subscribe();
  heartbeat().then(refreshLive);
}
async function refetchLatest() {
  const room = S.room;
  const { data } = await sb.from('messages').select('*').eq('room', room).order('created_at', { ascending: false }).limit(30);
  if (S.room !== room || !data) return;
  for (const m of data.reverse()) if (!S.msgs.some(x => x.id === m.id)) S.msgs.push(m);
  S.msgs.sort((a, b) => a.id - b.id);
  if (!inDM()) renderFeed(true);
}

async function sendMessage(text) {
  if (!text.trim()) return;
  const input = $('#msgIn');
  try {
    if (inDM()) await api('send', { match_id: S.match.data.id, text });
    else await api('send', { room: S.room, text });
    if (input) input.value = '';
    const before = inDM() ? S.match.msgs.length : S.msgs.length;
    setTimeout(() => { // realtime fallback
      if (inDM()) { if (S.match.msgs.length === before) loadDM(); }
      else if (S.msgs.length === before) refetchLatest();
    }, 2200);
  } catch (e) {
    if (e.status === 422 && input) input.value = '';
    toast(e.message, true);
  }
}
async function makeCall() {
  if (!S.me) return needName();
  const room = S.room;
  try {
    const { call } = await api('call', { mint: room });
    toast(`Called ${call.symbol ? '$' + call.symbol : 'it'} at ${usd(Number(call.mcap_at_call))}. It's on the board.`);
    loadBoard();
    setTimeout(() => { if (S.room === room) refetchLatest(); }, 1500);
  } catch (e) { toast(e.message, true); }
}

// ---------- pits panel ----------
function pitList() {
  const map = new Map();
  for (const r of S.live.rooms) if (MINT_RE.test(r.room)) map.set(r.room, { room: r.room, n: r.n, msgs: 0 });
  for (const h of S.hot) { const x = map.get(h.room) || { room: h.room, n: 0, msgs: 0 }; x.msgs = Number(h.msgs) || 0; map.set(h.room, x); }
  let list = [...map.values()].sort((a, b) => (b.n - a.n) || (b.msgs - a.msgs));
  if (PIT_CA) { list = list.filter(x => x.room !== PIT_CA); list.unshift({ room: PIT_CA, n: roomCount(PIT_CA), msgs: (S.hot.find(h => h.room === PIT_CA)?.msgs) || 0, pinned: true }); }
  return list.slice(0, 8);
}
function renderPits() {
  const el = $('#pits'); if (!el) return;
  if (!$('#pitList', el)) {
    el.innerHTML = `<div class="ph"><h2>${ICON.fire}Hot pits</h2><div class="right"><span class="pill-live"><i></i>LIVE</span></div></div>
      <form class="open" id="openForm" autocomplete="off"><div class="field"><label for="caIn" class="sr">Coin address</label><input id="caIn" placeholder="Paste any CA to open its pit" spellcheck="false"><button class="key dark" type="submit">Open</button></div></form>
      <div id="pitList"></div>`;
  }
  const list = pitList();
  const right = (c) => `<div class="chg ${dir(c.ch1h)}">${pct(c.ch1h)}<small>${c.mcap ? usd(c.mcap) : ''}</small></div>`;
  const rows = list.map(p => {
    const c = S.coins.get(p.room) || {};
    const bits = [];
    if (p.n) bits.push(`<span>${p.n} inside</span>${segs(heat(p.n), 'mini')}`);
    if (p.msgs) bits.push(`<span>${p.msgs} msgs/30m</span>`);
    if (!bits.length) bits.push(`<span>${p.pinned ? 'The home pit' : 'Open now'}</span>`);
    return `<button class="pit-row" data-open="${p.room}">${coinMark(p.room)}
      <div><b>${esc(sym(p.room))}</b>${p.pinned ? '<span class="pin">OUR PIT</span>' : ''} <span class="muted" style="font-size:12px">${p.pinned ? '' : esc(c.name || '')}</span>
        <div class="sub">${bits.join('')}</div></div>${right(c)}</button>`;
  });
  const listed = new Set(list.map(p => p.room));
  const trend = S.trend.filter(t => !listed.has(t.mint) && t.mint !== S.room).slice(0, Math.max(3, 7 - list.length));
  if (trend.length) {
    rows.push(`<div class="sub-h">Trending on Solana<span>last hour</span></div>`);
    for (const t of trend) {
      const c = S.coins.get(t.mint) || t;
      const perMin = Math.round((t.trades1h || 0) / 60);
      rows.push(`<button class="pit-row" data-open="${t.mint}">${coinMark(t.mint)}
        <div><b>$${esc(t.symbol)}</b> <span class="muted" style="font-size:12px">${esc(t.name && t.name !== t.symbol ? t.name : '')}</span>
          <div class="sub">${t.traders1h != null ? `<span>${nf(t.traders1h)} traders</span>` : ''}${segs(tradeHeat(perMin), 'mini')}<span>${nf(perMin)} trades/min</span></div></div>${right(c)}</button>`);
    }
  } else if (list.length <= 1) {
    rows.push('<div class="empty" style="padding:18px">Paste any CA above and you open its pit for everyone.</div>');
  }
  setHTML($('#pitList', el), rows.join(''));
}

// ---------- match ----------
function renderMatch() {
  const el = $('#matchCard'); if (!el) return;
  const st = S.match.status;
  const coinRoom = S.room !== 'floor' ? S.room : null;
  if (st === 'waiting') {
    setHTML(el, `${bubbles('bubbles')}<h2>Two strangers.<br>One bag.</h2>
      <p><span class="spin"></span> Looking for someone ${S.match.mint ? 'in the ' + esc(sym(S.match.mint)) + ' pit' : 'on the floor'}…</p>
      <div class="go"><button class="key" data-act="cancel-match">Cancel</button></div>
      <div class="waiting">${waitLine(true)}</div>`);
    return;
  }
  if (st === 'matched' && S.match.data) {
    setHTML(el, `${bubbles('bubbles')}<h2>Two strangers.<br>One bag.</h2><p>You're in a 1-on-1 with <b>${esc(S.match.data.partner)}</b>.</p>
      <div class="go"><button class="key" data-act="leave">Leave</button><button class="key primary" data-act="next">Next</button></div>`);
    return;
  }
  const mode = matchMode();
  const canCoin = !!coinRoom;
  setHTML(el, `${bubbles('bubbles')}<h2>Two strangers.<br>One bag.</h2>
    <p>Get matched 1-on-1 with someone in the same pit as you, or with anyone on the floor.</p>
    <div class="seg-ctl" role="group" aria-label="Match with">
      <button aria-pressed="${mode === 'coin'}" data-mode="coin">Same coin</button><button aria-pressed="${mode === 'any'}" data-mode="any">Anyone</button>
    </div>
    <div class="go">
      ${mode === 'coin' ? (canCoin ? `<span class="room" style="padding:7px 12px 7px 7px">${coinMark(coinRoom, 'sm')}${esc(sym(coinRoom))}</span>` : '<span class="muted" style="font-size:12px;max-width:16ch">Open a pit first to match on its coin</span>') : ''}
      <button class="key primary" data-act="match" ${mode === 'coin' && !canCoin ? 'disabled' : ''}>Match me</button>
    </div>
    <div class="waiting">${waitLine(false)}</div>`);
}
function waitLine(searching) {
  const w = (S.stats.waiting || 0) - (searching ? 1 : 0);
  const dot = '<span class="pill-live" style="padding:2px 6px"><i></i></span>';
  if (w > 0) return `${dot}${nf(w)} ${w === 1 ? 'person' : 'people'} waiting for a match`;
  const on = Math.max((S.live.total || 0) - 1, 0);
  if (on > 0) return `${dot}${nf(on)} other ${on === 1 ? 'person' : 'people'} on PIT right now`;
  return searching ? 'You go first in line. Anyone who hits Match me next gets you.' : '';
}
function stopPoll() { clearInterval(S.match.poll); S.match.poll = null; }
function matchMode() { return S.match.modeTouched ? S.match.mode : (S.room !== 'floor' ? 'coin' : 'any'); }
async function startMatch() {
  if (!S.me) return needName();
  const mode = matchMode();
  const mint = mode === 'coin' ? (S.room !== 'floor' ? S.room : null) : null;
  if (mode === 'coin' && !mint) return toast('Open a coin pit to match on its coin.', true);
  S.match.mint = mint;
  try { handleMatch(await api('match', { action: 'join', mode, mint })); } catch (e) { toast(e.message, true); }
}
function handleMatch(r) {
  if (r.status === 'matched' && r.match) {
    if (!(S.match.status === 'matched' && S.match.data?.id === r.match.id)) enterDM(r.match);
  } else if (r.status === 'waiting') {
    S.match.status = 'waiting';
    if (!S.match.poll) S.match.poll = setInterval(async () => {
      try { handleMatch(await api('match', null, 'GET')); } catch { /* keep trying */ }
    }, 2500);
    renderMatch();
  } else if (S.match.status === 'matched') {
    S.match.ended = true; renderFeed(); renderCompose();
  } else { S.match.status = 'idle'; stopPoll(); renderMatch(); }
}
async function loadDM() {
  const id = S.match.data?.id; if (!id) return;
  const { data } = await sb.from('dm_messages').select('*').eq('match_id', id).order('created_at').limit(300);
  if (S.match.data?.id !== id) return;
  S.match.msgs = data || []; renderFeed();
}
function enterDM(m) {
  stopPoll();
  S.match.status = 'matched'; S.match.data = m; S.match.msgs = []; S.match.ended = false;
  if (S.match.channel) sb.removeChannel(S.match.channel);
  S.match.channel = sb.channel('dm:' + m.id)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'dm_messages', filter: `match_id=eq.${m.id}` }, (p) => {
      if (S.match.data?.id !== m.id || S.match.msgs.some(x => x.id === p.new.id)) return;
      S.match.msgs.push(p.new); renderFeed(p.new.user_id === myId());
    })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'matches', filter: `id=eq.${m.id}` }, (p) => {
      if (p.new.ended_at) { S.match.ended = true; renderFeed(); renderCompose(); }
    })
    .subscribe();
  // fallback: notice when the other side leaves even if realtime drops
  S.match.poll = setInterval(async () => {
    try { const r = await api('match', null, 'GET'); if (r.status !== 'matched' || r.match?.id !== m.id) { S.match.ended = true; stopPoll(); renderFeed(); renderCompose(); } } catch { /* ignore */ }
  }, 6000);
  loadDM(); renderChatHead(); renderRooms(); renderCompose(); renderMatch(); heartbeat();
  if (m.mint) loadCoins([m.mint]).then(renderChatHead);
  toast(`Matched with ${m.partner}. Say hi.`);
  window.scrollTo({ top: $('#chat')?.offsetTop - 10 || 0, behavior: 'smooth' });
}
async function leaveDM(next = false) {
  try { await api('match', { action: 'leave' }); } catch { /* already gone */ }
  stopPoll();
  if (S.match.channel) { sb.removeChannel(S.match.channel); S.match.channel = null; }
  S.match.status = 'idle'; S.match.data = null; S.match.msgs = []; S.match.ended = false;
  renderChatHead(); renderRooms(); renderFeed(); renderCompose(); renderMatch(); heartbeat();
  if (next) startMatch();
}

// ---------- board ----------
async function loadBoard() {
  try { S.board = await api('board', null, 'GET'); } catch { return; }
  const mints = [...(S.board.rows || []), ...(S.board.last?.rows || [])].map(r => r.mint);
  renderBoard(S.view === 'callers');
  await loadCoins(mints);
  renderBoard(S.view === 'callers');
}
function boardRows(rows, paidFor) {
  return rows.map((r, i) => `<tr><td><span class="rank ${i < 3 ? 'top' : ''}">${r.rank}</span></td>
    <td><span class="u"><span class="av">${avatar(r.name)}</span>${esc(r.name)}${paidFor && paidFor.has(r.rank) ? '<span class="paidtag">PAID</span>' : ''}</span></td>
    <td><button class="coinlink" data-open="${esc(r.mint)}">${coinMark(r.mint, 'sm')}${esc(r.symbol ? '$' + r.symbol : sym(r.mint))}</button></td>
    <td class="num mono">${usd(r.mcap_at_call)}</td><td class="num mono">${usd(r.mcap_now)}</td>
    <td class="num"><span class="x ${r.multiple >= 0.995 ? 'up' : 'down'}">${mult(r.multiple)}</span></td>
    <td class="num muted">${r.called_at ? ago(r.called_at) : ''}</td></tr>`).join('');
}
function boardEmptyHTML() {
  const callable = S.trend.filter(t => (S.coins.get(t.mint)?.mcap || t.mcap) >= 10000).slice(0, 6);
  return `<div class="board-empty">
    <div><b>Week ${boardWeekNo()} is open. The first good call takes #1.</b>
      <p>Open any coin's pit and hit Call it. We lock the market cap that second and rank you by what the coin does next. The top 3 get paid when the week ends.</p></div>
    ${callable.length ? `<div class="callable"><span class="l">Callable right now</span><div class="row">${callable.map(t => `<button class="chip" data-open="${t.mint}">${coinMark(t.mint, 'sm')}$${esc(t.symbol)} <span class="muted">${usd(S.coins.get(t.mint)?.mcap || t.mcap)}</span></button>`).join('')}</div></div>` : ''}
  </div>`;
}
function renderBoard(full = false) {
  const el = $('#board'); if (!el) return;
  const b = S.board;
  const rows = b?.rows || [];
  const shown = full ? rows : rows.slice(0, 10);
  setHTML(el, `<div class="ph"><h2>${ICON.bars}Callers board</h2><span class="chip" style="padding:2px 8px">This week</span>
      <div class="right long">Top 3 every week get paid from $PIT creator fees. Every payout is posted with its Solscan link.</div></div>
    ${shown.length ? `<table><thead><tr><th>#</th><th>Caller</th><th>Coin</th><th class="num">Called at</th><th class="num">Now</th><th class="num">Multiple</th><th class="num">Called</th></tr></thead><tbody>${boardRows(shown)}</tbody></table>`
      : boardEmptyHTML()}
    <div class="board-foot"><span>Your best call this week counts. Board resets Monday 00:00 UTC.</span>${!full ? '<a href="/callers" data-nav="/callers" style="font-weight:800;color:var(--accent-deep)">Full board and payouts</a>' : ''}</div>`);
  if (full) {
    const lw = $('#lastweek'); if (!lw) return;
    const last = b?.last?.rows || [];
    const paid = (b?.payouts || []).filter(p => p.week_start === b?.last?.week);
    const paidSet = new Set(paid.map(p => p.rank));
    lw.innerHTML = `<h2 style="margin-top:0">Last week's final board</h2>
      ${last.length ? `<table><thead><tr><th>#</th><th>Caller</th><th>Coin</th><th class="num">Called at</th><th class="num">End</th><th class="num">Multiple</th><th class="num"></th></tr></thead><tbody>${boardRows(last.slice(0, 10), paidSet)}</tbody></table>` : '<p>No board last week. PIT is new, so this week is the first one.</p>'}
      <h2>Payouts</h2>
      ${(b?.payouts || []).length ? `<ul>${b.payouts.map(p => `<li>Week of ${esc(p.week_start)}, #${p.rank} ${esc(p.name)}${p.amount ? ', ' + esc(p.amount) : ''}: <a href="${/^https:\/\//.test(p.tx) ? esc(p.tx) : 'https://solscan.io/tx/' + esc(p.tx)}" target="_blank" rel="noopener">Solscan</a></li>`).join('')}</ul>` : '<p>The first payout goes out after this week ends. Every one shows up here with its Solscan link.</p>'}`;
  }
}

// ---------- how it works ----------
function howHTML() {
  return `<section class="panel prose">
    <h1>How PIT works</h1>
    <p>PIT is a live chat for the trenches, inspired by TWO. Every coin gets its own room, and calls made inside it are scored by what the coin did after.</p>
    <h2>The Floor</h2><p>One live room for everyone online. You need a name, nothing else. No email, no password, no wallet.</p>
    <h2>Coin pits</h2><p>Paste any Solana CA and you're in that coin's pit with everyone watching it right now. You can also paste a CA anywhere on the page. Any CA posted in a chat turns into a button that opens its pit.</p>
    <h2>Two strangers. One bag.</h2><p>Hit Match me to get a private 1-on-1. Pick Same coin to meet someone in the pit you're in, or Anyone to meet someone from the whole floor. Next finds someone new. Only the two of you can read the chat.</p>
    <h2>Calls and the Callers board</h2>
    <ul>
      <li>Hit Call it inside a coin's pit. The server reads the market cap at that second and locks it. Nobody can edit it after.</li>
      <li>Your multiple is the market cap now divided by the market cap at your call. Your best call of the week is the one that counts.</li>
      <li>One call per coin per week. Calls open at $10K market cap.</li>
      <li>The board resets every Monday at 00:00 UTC and last week's final board is saved.</li>
    </ul>
    <h2>Weekly payouts</h2>
    <ul>
      <li>The top 3 callers each week get paid from $PIT creator fees.</li>
      <li>Add a payout wallet in your badge (click your avatar). Paste a public address. You never connect or sign anything.</li>
      <li>The dev checks the top 3 and sends the payouts by hand. Every payout is posted on the Callers page with its Solscan link.</li>
    </ul>
    <h2>Safety</h2>
    <ul>
      <li>Messages that look like a seed phrase or a private key are stopped before they are sent.</li>
      <li>Links only work for known sites like dexscreener, pump.fun, solscan, birdeye, gmgn, axiom and x.com. Anything else is blocked.</li>
      <li>Report or block anyone by hovering their message. Three reports mute someone for an hour.</li>
      <li>Nobody from PIT will ever DM you or ask you to send anything.</li>
    </ul>
    <p style="margin-top:24px"><a class="key primary" href="/" data-nav="/">Go to the floor</a></p>
  </section>`;
}

// ---------- modals ----------
function needName() {
  toast('Pick a name first. It takes two seconds.');
  const i = $('#nameIn'); if (i) { i.focus(); i.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
}
function badgeModal() {
  if (!S.me) return needName();
  const wrap = document.createElement('div');
  wrap.className = 'modal';
  wrap.innerHTML = `<form class="panel" id="badgeForm" autocomplete="off">
      <h2><span class="av" style="width:46px;height:46px">${avatar(S.me.name)}</span>Your badge</h2>
      <label for="bName">Name</label><div class="field"><input id="bName" maxlength="18" value="${esc(S.me.name)}"></div>
      <label for="bWallet">Payout wallet (optional)</label><div class="field"><input id="bWallet" spellcheck="false" placeholder="Public Solana address" value="${esc(S.me.payout_wallet || '')}"></div>
      <p class="help">Finish top 3 on the weekly Callers board and your share of $PIT creator fees goes here. Paste a public address only. Never a seed phrase or private key.</p>
      <div class="acts"><button class="key" type="button" data-close>Cancel</button><button class="key primary" type="submit">Save</button></div>
    </form>`;
  document.body.appendChild(wrap);
  const close = () => wrap.remove();
  wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', function onKey(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', onKey); } });
  $('#badgeForm', wrap).addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#bName', wrap).value.trim(); const wallet = $('#bWallet', wrap).value.trim();
    if (wallet && !MINT_RE.test(wallet)) return toast('That is not a Solana address.', true);
    try {
      const body = { wallet }; if (name !== S.me.name) body.name = name;
      const { profile } = await api('profile', body);
      S.me = profile; close(); toast('Saved.'); renderTop(); renderCompose();
    } catch (err) { toast(err.message, true); }
  });
  $('#bName', wrap).focus();
}

// ---------- navigation ----------
function parse() {
  const p = location.pathname;
  if (p.startsWith('/pit/')) { const m = p.split('/')[2]; if (MINT_RE.test(m)) return { view: 'pit', room: m }; }
  if (p === '/callers') return { view: 'callers' };
  if (p === '/how') return { view: 'how' };
  return { view: 'home', room: 'floor' };
}
function go(path) { if (location.pathname !== path) history.pushState({}, '', path); route(); }
function openPit(mint) {
  if (!MINT_RE.test(mint)) return toast("That doesn't look like a Solana CA.", true);
  S.recent = [mint, ...S.recent.filter(x => x !== mint)].slice(0, 6); save('pit-recent', S.recent);
  if (inDM()) { toast('Leave your 1-on-1 first to open another pit.'); return; }
  go('/pit/' + mint);
}
function route() {
  if (!S.trendStarted) { S.trendStarted = true; loadTrend(); }
  const r = parse();
  const prevView = S.view;
  S.view = r.view;
  const gridView = r.view === 'home' || r.view === 'pit';
  const prevGrid = prevView === 'home' || prevView === 'pit';
  if (gridView) {
    const newRoom = r.room || 'floor';
    const roomChanged = newRoom !== S.room || !prevGrid || !$('#feed');
    S.room = newRoom;
    if (!prevGrid || !$('#feed')) shell(); else { renderTop(); renderBanner(); renderPits(); renderMatch(); }
    if (roomChanged) loadRoom();
    document.title = S.room === 'floor' ? 'PIT · Every coin has a pit' : `${sym(S.room)} pit · PIT`;
  } else {
    shell();
    document.title = r.view === 'callers' ? 'Callers board · PIT' : 'How it works · PIT';
    if (r.view === 'callers') loadBoard();
  }
  if (r.view !== 'pit' && r.view !== 'home') window.scrollTo(0, 0);
}
function renderAll() { renderTape(); renderBanner(); renderChatHead(); renderRooms(); renderFeed(); renderCompose(); renderPits(); renderMatch(); renderBoard(); }

// ---------- live data ----------
async function heartbeat() {
  if (!S.session) return;
  try { await sb.rpc('pit_here', { p_room: inDM() ? 'dm' : S.room }); } catch { /* ignore */ }
}
async function refreshLive() {
  try {
    const [live, stats, hot] = await Promise.all([sb.rpc('pit_live'), sb.rpc('pit_stats'), sb.rpc('pit_hot', { p_minutes: 30 })]);
    if (live.data) S.live = live.data;
    if (stats.data) S.stats = stats.data;
    if (hot.data) S.hot = hot.data;
    const mints = [...pitList().map(p => p.room), ...(S.room !== 'floor' ? [S.room] : []), ...S.recent];
    renderBanner(); renderRooms(); renderPits(); renderMatch(); renderChatHead();
    await loadCoins(mints);
    renderBanner(); renderRooms(); renderPits(); renderChatHead();
    if (S.msgs.some(m => m.kind === 'call')) renderFeed(false);
  } catch { /* try again next tick */ }
}

// ---------- events ----------
document.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-nav],[data-open],[data-act],[data-copy],[data-mode]');
  if (!t) return;
  if (t.dataset.nav) { e.preventDefault(); if (inDM() && t.dataset.nav === '/') { toast('Leave your 1-on-1 first.'); return; } go(t.dataset.nav); return; }
  if (t.dataset.open) { e.preventDefault(); openPit(t.dataset.open); return; }
  if (t.dataset.copy) {
    try { await navigator.clipboard.writeText(t.dataset.copy); toast('CA copied.'); } catch { toast(t.dataset.copy); }
    return;
  }
  if (t.dataset.mode) { S.match.mode = t.dataset.mode; S.match.modeTouched = true; renderMatch(); return; }
  const a = t.dataset.act;
  if (a === 'focus-ca') {
    e.preventDefault();
    if (S.view !== 'home' && S.view !== 'pit') { go('/'); setTimeout(() => $('#caIn')?.focus(), 50); return; }
    const i = $('#caIn'); i?.scrollIntoView({ block: 'center', behavior: 'smooth' }); i?.focus();
  } else if (a === 'focus-match') {
    e.preventDefault();
    if (S.view !== 'home' && S.view !== 'pit') go('/');
    setTimeout(() => $('#matchCard')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
  } else if (a === 'badge') badgeModal();
  else if (a === 'call') makeCall();
  else if (a === 'match') startMatch();
  else if (a === 'cancel-match') { stopPoll(); S.match.status = 'idle'; renderMatch(); try { await api('match', { action: 'cancel' }); } catch { /* ok */ } }
  else if (a === 'leave') leaveDM(false);
  else if (a === 'next') leaveDM(true);
  else if (a === 'block') {
    S.blocked.add(t.dataset.uid); save('pit-blocked', [...S.blocked]); renderFeed(false); toast('Blocked. You won’t see their messages.');
  } else if (a === 'report') {
    if (!S.session) return;
    try { await api('report', { user_id: t.dataset.uid, message_id: t.dataset.mid ? Number(t.dataset.mid) : null }); toast('Reported. Thanks for keeping the floor clean.'); }
    catch (err) { toast(err.message, true); }
  }
});
document.addEventListener('submit', async (e) => {
  const f = e.target;
  if (f.id === 'joinForm') {
    e.preventDefault();
    const name = $('#nameIn').value.trim();
    if (!name) return toast('Pick a name first.', true);
    try { const { profile } = await api('profile', { name }); S.me = profile; renderTop(); renderCompose(); renderFeed(false); $('#msgIn')?.focus(); toast(`You're on the floor, ${profile.name}.`); }
    catch (err) { toast(err.message, true); }
  } else if (f.id === 'sendForm') {
    e.preventDefault();
    const i = $('#msgIn'); const text = i.value;
    if (!text.trim()) return;
    i.disabled = true; await sendMessage(text); i.disabled = false; i.focus();
  } else if (f.id === 'openForm') {
    e.preventDefault();
    const v = $('#caIn').value.trim();
    const m = v.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/);
    if (!m) return toast('Paste a Solana CA, like the one on pump.fun or dexscreener.', true);
    openPit(m[0]);
  }
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'nameIn') { S.nameDraft = e.target.value; const a = $('#draftAv'); if (a) a.innerHTML = avatar(S.nameDraft || 'you'); }
});
document.addEventListener('paste', (e) => {
  if (e.target.closest && e.target.closest('input,textarea')) return;
  const text = (e.clipboardData?.getData('text') || '').trim();
  if (MINT_RE.test(text)) { e.preventDefault(); openPit(text); }
});
window.addEventListener('popstate', route);

// ---------- boot ----------
async function boot() {
  route();
  try {
    const { data } = await sb.auth.getSession();
    S.session = data.session;
    if (!S.session) { const r = await sb.auth.signInAnonymously(); S.session = r.data?.session || null; }
  } catch { S.session = null; }
  sb.auth.onAuthStateChange((_e, session) => { S.session = session; });
  if (S.session) {
    try {
      const { data } = await sb.from('profiles').select('id,name,payout_wallet,muted_until').eq('id', S.session.user.id).maybeSingle();
      S.me = data || null;
    } catch { /* stays null */ }
  }
  renderTop(); renderCompose();
  await heartbeat();
  refreshLive(); loadBoard();
  if (S.me) {
    try {
      const r = await api('match', null, 'GET');
      if (r.status === 'matched') enterDM(r.match);
      else if (r.status === 'waiting') await api('match', { action: 'cancel' });
    } catch { /* ignore */ }
  }
  setInterval(heartbeat, 25000);
  setInterval(() => { if (!document.hidden) refreshLive(); }, 15000);
  setInterval(() => { if (!document.hidden) loadBoard(); }, 60000);
  setInterval(loadTrend, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { heartbeat(); refreshLive(); loadTrend(); } });
}
boot();
