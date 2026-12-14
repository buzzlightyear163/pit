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
  live: { total: 0, rooms: [] }, stats: {}, hot: [],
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
  own.sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0));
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
        S.coins.set(m, { symbol: p.baseToken.symbol, name: p.baseToken.name, image: p.info?.imageUrl || null, mcap: Number(p.marketCap ?? p.fdv) || null, ch1h: p.priceChange?.h1 ?? null, ts: Date.now() });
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
  const label = (c.symbol || (m === PIT_CA ? 'PIT' : '?'))[0]?.toUpperCase() || '?';
  if (c.image && /^https:\/\//.test(c.image)) return `<span class="c ${cls}"><img src="${esc(c.image)}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>`;
  if (m === PIT_CA) return `<span class="c ${cls}" style="background:var(--accent);color:#fff">P</span>`;
  return `<span class="c ${cls}">${esc(label)}</span>`;
}
function sym(m) { const c = S.coins.get(m); return c?.symbol ? '$' + c.symbol : (m === PIT_CA ? '$PIT' : short(m)); }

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

// ---------- banner ----------
function renderBanner() {
  const el = $('#banner'); if (!el) return;
  const rooms = S.live.rooms.filter(r => MINT_RE.test(r.room));
  const loud = rooms[0] || (PIT_CA ? { room: PIT_CA, n: roomCount(PIT_CA) } : null);
  const hotMsgs = loud ? (S.hot.find(h => h.room === loud.room)?.msgs || 0) : 0;
  setHTML(el, `
    ${megaphone('mascot', true)}
    <div class="id">
      <h1>$PIT ${ICON.bars6}</h1>
      <div class="row">
        ${PIT_CA ? `<button class="chip mono" style="font-weight:500" data-copy="${PIT_CA}" title="Copy CA">${short(PIT_CA)} ${ICON.copy}</button>
        <a class="chip" href="https://pump.fun/coin/${PIT_CA}" target="_blank" rel="noopener">pump.fun</a>
        <a class="chip" href="https://dexscreener.com/solana/${PIT_CA}" target="_blank" rel="noopener">dexscreener</a>` : ''}
      </div>
      <p class="tag">Every coin has a pit. Paste a CA and talk it out with everyone watching the same chart.</p>
    </div>
    <div class="vr"></div>
    <div class="loud">
      <h3>Loudest pit right now</h3>
      ${loud ? `<div class="who" data-open="${loud.room}">${coinMark(loud.room)}<div><b>${esc(sym(loud.room))}</b> <span>${loud.n || 0} inside</span></div></div>
      ${segs(heat(loud.n || 0))}
      <small><span><b>${Math.round(hotMsgs / 30 * 10) / 10}</b> msgs a minute</span><span>Heat ${heat(loud.n || 0)}/5</span></small>` : '<p class="muted">Paste a CA to open the first pit.</p>'}
    </div>
    <div class="vr"></div>
    <div class="stats">
      <div class="stat"><h3>${ICON.dot}On the floor</h3><b>${(S.live.total || 0).toLocaleString('en-US')}</b><small>people online</small></div>
      <div class="stat"><h3>${ICON.pits}Pits open</h3><b>${(S.stats.pits_24h || 0).toLocaleString('en-US')}</b><small>coins with a room today</small></div>
      <div class="stat"><h3>${ICON.bars}Calls today</h3><b>${(S.stats.calls_today || 0).toLocaleString('en-US')}</b><small>top 3 paid weekly</small></div>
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
    setHTML(el, `<h2>${ICON.chat}The Floor</h2><span class="pill-live"><i></i>LIVE</span><div class="right">${roomCount('floor')} here</div>`);
    return;
  }
  const c = S.coins.get(S.room) || {};
  const ch = c.ch1h;
  setHTML(el, `<div class="roomhead">${coinMark(S.room, 'lg')}<div>
      <div class="t">${esc(sym(S.room))} pit</div>
      <div class="s">${c.name ? `<span>${esc(c.name)}</span>` : ''}<span>${usd(c.mcap)} mcap</span>${ch != null ? `<span class="${ch >= 0 ? 'up' : 'down'}">${ch >= 0 ? '+' : ''}${Number(ch).toFixed(1)}% 1h</span>` : ''}
      <a href="https://dexscreener.com/solana/${S.room}" target="_blank" rel="noopener">Chart</a><a href="https://pump.fun/coin/${S.room}" target="_blank" rel="noopener">pump.fun</a><button class="key soft" data-copy="${S.room}">Copy CA</button></div></div></div>
    <div class="right"><span class="pill-live"><i></i>LIVE</span>${roomCount(S.room)} here</div>`);
}
function renderRooms() {
  const el = $('#rooms'); if (!el) return;
  if (inDM()) { setHTML(el, '<span class="muted" style="font-size:12px;padding:4px 2px">Private 1-on-1. Nobody else can read this chat.</span>'); return; }
  const list = [{ room: 'floor' }];
  if (PIT_CA) list.push({ room: PIT_CA });
  for (const r of S.recent) if (r !== PIT_CA && !list.some(x => x.room === r)) list.push({ room: r });
  if (S.room !== 'floor' && !list.some(x => x.room === S.room)) list.push({ room: S.room });
  setHTML(el, list.slice(0, 8).map(({ room }) => room === 'floor'
    ? `<button class="room" aria-pressed="${S.room === 'floor'}" data-nav="/"><span class="c sm" style="background:var(--accent);color:#fff">F</span>Floor <em>${roomCount('floor')}</em></button>`
    : `<button class="room" aria-pressed="${S.room === room}" data-open="${room}">${coinMark(room, 'sm')}${esc(sym(room))} <em>${roomCount(room)}</em></button>`).join('')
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
function renderFeed(stick = true) {
  const el = $('#feed'); if (!el) return;
  const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  let html = '';
  if (inDM()) {
    html = `<div class="msg sys" style="grid-template-columns:1fr;text-align:center;color:var(--muted);font-size:12px">You're matched with ${esc(S.match.data.partner)}. Never send money or share keys, and nobody from PIT will ever DM you.</div>`;
    html += S.match.msgs.map(m => msgHTML(m, true)).join('');
    if (S.match.ended) html += `<div class="ended">This chat has ended. <button class="key small primary" data-act="next">Find someone new</button></div>`;
  } else if (!S.msgs.length && S.loadingRoom) {
    html = '<div class="empty"><span class="spin"></span></div>';
  } else if (!S.msgs.length) {
    html = S.room === 'floor'
      ? '<div class="empty"><b>The floor is quiet.</b>Pick a name and say gm, or paste a CA to open its pit.</div>'
      : `<div class="empty"><b>You're first in the ${esc(sym(S.room))} pit.</b>Say something, or hit Call it to lock the market cap.</div>`;
  } else {
    html = S.msgs.map(m => msgHTML(m)).join('');
  }
  if (!setHTML(el, html)) return;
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
    el.innerHTML = `<div class="ph"><h2>${ICON.fire}Hot pits</h2><div class="right">by people inside</div></div>
      <form class="open" id="openForm" autocomplete="off"><div class="field"><label for="caIn" class="sr">Coin address</label><input id="caIn" placeholder="Paste any CA to open its pit" spellcheck="false"><button class="key dark" type="submit">Open</button></div></form>
      <div id="pitList"></div>`;
  }
  const list = pitList();
  setHTML($('#pitList', el), list.map(p => { const c = S.coins.get(p.room) || {}; return `<button class="pit-row" data-open="${p.room}">${coinMark(p.room)}
      <div><b>${esc(sym(p.room))}</b>${p.pinned ? '<span class="pin">OUR PIT</span>' : ''} <span class="muted" style="font-size:12px">${esc(c.name || '')}</span>
        <div class="sub"><span>${p.n} inside</span>${segs(heat(p.n), 'mini')}${p.msgs ? `<span>${p.msgs} msgs/30m</span>` : ''}</div></div>
      <div class="chg ${c.ch1h == null ? '' : c.ch1h >= 0 ? 'up' : 'down'}">${c.ch1h == null ? '' : (c.ch1h >= 0 ? '+' : '') + Number(c.ch1h).toFixed(1) + '%'}<small>${usd(c.mcap)}</small></div></button>`; }).join('')
    + (list.length <= 1 ? '<div class="empty" style="padding:18px">Paste any CA above and you open its pit for everyone.</div>' : ''));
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
      <div class="waiting">${S.stats.waiting || 0} people waiting for a match</div>`);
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
    <div class="waiting"><span class="pill-live" style="padding:2px 6px"><i></i></span>${S.stats.waiting || 0} people waiting for a match</div>`);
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
function renderBoard(full = false) {
  const el = $('#board'); if (!el) return;
  const b = S.board;
  const rows = b?.rows || [];
  const shown = full ? rows : rows.slice(0, 10);
  setHTML(el, `<div class="ph"><h2>${ICON.bars}Callers board</h2><span class="chip" style="padding:2px 8px">This week</span>
      <div class="right long">Top 3 every week get paid from $PIT creator fees. Every payout is posted with its Solscan link.</div></div>
    ${shown.length ? `<table><thead><tr><th>#</th><th>Caller</th><th>Coin</th><th class="num">Called at</th><th class="num">Now</th><th class="num">Multiple</th><th class="num">Called</th></tr></thead><tbody>${boardRows(shown)}</tbody></table>`
      : '<div class="empty"><b>No calls yet this week.</b>Open a coin pit and hit Call it. We lock the market cap and track your multiple from there.</div>'}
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
function renderAll() { renderBanner(); renderChatHead(); renderRooms(); renderFeed(); renderCompose(); renderPits(); renderMatch(); renderBoard(); }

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
  setInterval(refreshLive, 15000);
  setInterval(loadBoard, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { heartbeat(); refreshLive(); } });
}
boot();
