// PIT api: every write goes through here so the safety filter, call stamping
// and rate limits can't be skipped from a browser.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { wordlist } from 'npm:@scure/bip39@1.6.0/wordlists/english';
const BIP39 = new Set<string>(wordlist);

const URL_ = Deno.env.get('SUPABASE_URL')!;
function serviceKey(): string {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (legacy) return legacy;
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
    return keys.default || Object.values(keys)[0] as string;
  } catch { return ''; }
}
const db = createClient(URL_, serviceKey(), { auth: { persistSession: false, autoRefreshToken: false } });

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-admin-key',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
function json(status: number, body: unknown, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json', 'cache-control': 'no-store', ...extra } });
}

// ---------- helpers ----------
const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const NAME_RE = /^[A-Za-z0-9_.-]{2,18}$/;
const RESERVED = ['pit', 'usepit', 'admin', 'mod', 'moderator', 'support', 'team', 'dev', 'voss', 'vossdev', 'official', 'system', 'pumpfun', 'pump', 'helpdesk', 'staff'];
function nameProblem(name: string) {
  if (!NAME_RE.test(name)) return 'Use 2 to 18 letters, numbers, dots, dashes or underscores.';
  const n = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (RESERVED.some(r => n === r || n.startsWith(r + 'official')) || n.endsWith('support') || n.startsWith('admin')) return 'That name is reserved. Pick another one.';
  return null;
}
function weekStart(d = new Date()) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
  return t.toISOString().slice(0, 10);
}
function prevWeek(week: string) {
  const d = new Date(week + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 7); return d.toISOString().slice(0, 10);
}
async function userFrom(req: Request) {
  const h = req.headers.get('authorization') || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!token || token.startsWith('sb_')) return null;
  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user) return null;
  return data.user;
}
async function profileOf(uid: string) {
  const { data } = await db.from('profiles').select('id,name,muted_until,payout_wallet').eq('id', uid).maybeSingle();
  return data;
}
const muted = (p: any) => p?.muted_until && new Date(p.muted_until) > new Date();
const MUTED_MSG = 'You were reported by several people and are muted for a while.';

// ---------- coin data ----------
function pickPair(pairs: any[], mint: string) {
  const own = (Array.isArray(pairs) ? pairs : []).filter(p => p?.baseToken?.address === mint);
  if (!own.length) return null;
  own.sort((a, b) => ((b.volume?.h24 || 0) - (a.volume?.h24 || 0)) || ((b.liquidity?.usd || 0) - (a.liquidity?.usd || 0)));
  return own[0];
}
async function coinInfo(mint: string) {
  try {
    const r = await fetch(`https://api.dexscreener.com/tokens/v1/solana/${mint}`, { headers: { accept: 'application/json' } });
    if (r.ok) {
      const p = pickPair(await r.json(), mint);
      if (p) return { symbol: p.baseToken.symbol, name: p.baseToken.name, image: p.info?.imageUrl || null, mcap: Number(p.marketCap ?? p.fdv) || null, price: Number(p.priceUsd) || null };
    }
  } catch { /* fall through */ }
  try {
    const r = await fetch(`https://frontend-api-v3.pump.fun/coins/${mint}`, { headers: { accept: 'application/json', origin: 'https://pump.fun', referer: 'https://pump.fun/' } });
    if (r.ok) {
      const c = await r.json();
      if (c?.mint === mint && c.usd_market_cap) return { symbol: c.symbol, name: c.name, image: c.image_uri || null, mcap: Number(c.usd_market_cap) || null, price: null };
    }
  } catch { /* nothing */ }
  return null;
}
async function mcaps(mints: string[]) {
  const out: Record<string, number> = {};
  const list = [...new Set(mints)].filter(m => MINT_RE.test(m));
  for (let i = 0; i < list.length; i += 30) {
    const chunk = list.slice(i, i + 30);
    try {
      const r = await fetch(`https://api.dexscreener.com/tokens/v1/solana/${chunk.join(',')}`);
      if (!r.ok) continue;
      const pairs = await r.json();
      for (const m of chunk) { const p = pickPair(pairs, m); if (p) out[m] = Number(p.marketCap ?? p.fdv) || 0; }
    } catch { /* skip chunk */ }
  }
  return out;
}

// ---------- trending on Solana (fallback when a browser can't reach GeckoTerminal) ----------
const SKIP_BASE = new Set(['So11111111111111111111111111111111111111112', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB']);
const numOr = (v: unknown) => (v === null || v === undefined || v === '' || !isFinite(Number(v)) ? null : Number(v));
function mapTrending(j: any) {
  const toks = new Map<string, any>((j?.included || []).filter((x: any) => x?.type === 'token').map((x: any) => [x.id, x.attributes || {}]));
  const out: any[] = []; const seen = new Set<string>();
  for (const p of j?.data || []) {
    const a = p?.attributes || {};
    const tid = p?.relationships?.base_token?.data?.id || '';
    const mint = String(tid).replace(/^solana_/, '');
    if (!MINT_RE.test(mint) || seen.has(mint) || SKIP_BASE.has(mint)) continue;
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
      trades1h: (tx.h1?.buys || 0) + (tx.h1?.sells || 0), traders1h: numOr(tx.h1?.unique_traders),
      vol1h: numOr(a.volume_usd?.h1),
    });
  }
  return out.slice(0, 16);
}
let trendCache: { at: number; coins: any[] } | null = null;
async function trending() {
  if (trendCache && Date.now() - trendCache.at < 60_000) return trendCache.coins;
  try {
    const r = await fetch('https://api.geckoterminal.com/api/v2/networks/solana/trending_pools?include=base_token&duration=1h', { headers: { accept: 'application/json' } });
    if (r.ok) { const coins = mapTrending(await r.json()); if (coins.length) trendCache = { at: Date.now(), coins }; }
  } catch { /* keep the last list */ }
  return trendCache?.coins || [];
}

// ---------- safety filter ----------
const ALLOWED = ['x.com', 'twitter.com', 'dexscreener.com', 'pump.fun', 'solscan.io', 'birdeye.so', 'gmgn.ai', 'axiom.trade', 'jup.ag', 'raydium.io', 'rugcheck.xyz', 'bubblemaps.io', 'photon-sol.tinyastro.io', 'bullx.io', 'usepit.fun', 'geckoterminal.com', 'coingecko.com', 'solana.fm', 'orb.helius.dev'];
const TLDS = 'com|net|org|io|xyz|fun|app|gg|co|me|ai|so|to|sh|site|online|live|pro|info|biz|cc|top|club|ru|lol|wtf|link|click|finance|exchange|claims?|vip|tech|dev|page|ws|tv|us|uk|de|cloud|store|shop|network|money|cash|trade|digital|ly|gl|gd|bio|art|world|zone|space|website|icu|cfd|sbs|bond|today|events|rewards?|gift|airdrop|wallet|software|systems|run|bot|chat|social|one|tk|ml|ga|cf|pw|in|eu|ca|au|it|fr|es|nl|ch|jp|cn|kr|br|mx';
const URL_RE = new RegExp(`(?:https?:\\/\\/|www\\.)[^\\s]+|\\b(?:[a-z0-9-]+\\.)+(?:${TLDS})\\b(?:\\/[^\\s]*)?`, 'gi');
function linkAllowed(u: string) {
  let h = '';
  try { h = new URL(/^https?:\/\//i.test(u) ? u : 'https://' + u).hostname.toLowerCase(); } catch { return false; }
  if (!h || h.includes('xn--')) return false;
  return ALLOWED.some(d => h === d || h.endsWith('.' + d));
}
function checkText(raw: string) {
  const text = raw.replace(/[\u200B-\u200F\u2060\uFEFF]/g, '');
  const words = text.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  for (let i = 0; i + 12 <= words.length; i++) {
    let hits = 0;
    for (let j = i; j < i + 12; j++) if (BIP39.has(words[j])) hits++;
    if (hits >= 11) return 'That looks like a seed phrase, so it was not sent. Never share it with anyone.';
  }
  if (/[1-9A-HJ-NP-Za-km-z]{80,}/.test(text) || /\[\s*\d{1,3}(?:\s*,\s*\d{1,3}){31,}\s*\]/.test(text)) {
    return 'That looks like a private key, so it was not sent. Never share it with anyone.';
  }
  for (const u of (text.match(URL_RE) || []).map(x => x.replace(/[),.!?]+$/, ''))) {
    if (!linkAllowed(u)) return 'Links are limited to known sites like dexscreener, pump.fun, solscan and x.com, so this one was not sent.';
  }
  return null;
}

// ---------- board ----------
let boardCache: { at: number; week: string; rows: any[] } | null = null;
async function computeBoard(week: string) {
  const { data: calls } = await db.from('calls').select('*').eq('week_start', week).order('created_at', { ascending: true }).limit(2000);
  if (!calls?.length) return [];
  const now = await mcaps(calls.map(c => c.mint));
  const best = new Map<string, any>();
  for (const c of calls) {
    const cur = now[c.mint];
    if (!cur || !c.mcap_at_call) continue;
    const multiple = cur / Number(c.mcap_at_call);
    const prev = best.get(c.user_id);
    if (!prev || multiple > prev.multiple) best.set(c.user_id, { ...c, mcap_now: cur, multiple });
  }
  return [...best.values()].sort((a, b) => b.multiple - a.multiple);
}
const pub = (r: any, i: number) => ({
  rank: i + 1, name: r.name, mint: r.mint, symbol: r.symbol, image: r.image || null,
  mcap_at_call: Number(r.mcap_at_call), mcap_now: Number(r.mcap_now ?? r.mcap_end), multiple: Number(r.multiple), called_at: r.created_at,
});
async function lastWeekResults(last: string) {
  const { data: saved } = await db.from('weekly_results').select('*').eq('week_start', last).order('rank');
  if (saved?.length) return saved;
  // freeze last week the first time anyone asks after it ended
  const rows = (await computeBoard(last)).slice(0, 10);
  if (rows.length) {
    await db.from('weekly_results').upsert(rows.map((r, i) => ({
      week_start: last, rank: i + 1, user_id: r.user_id, name: r.name, mint: r.mint, symbol: r.symbol,
      mcap_at_call: r.mcap_at_call, mcap_end: r.mcap_now, multiple: r.multiple,
    })), { onConflict: 'week_start,rank' });
    const { data } = await db.from('weekly_results').select('*').eq('week_start', last).order('rank');
    return data || [];
  }
  return [];
}

// ---------- routes ----------
async function route(req: Request, action: string): Promise<Response> {
  const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};

  if (action === 'board') {
    const week = weekStart();
    if (!boardCache || boardCache.week !== week || Date.now() - boardCache.at > 45_000) {
      boardCache = { at: Date.now(), week, rows: await computeBoard(week) };
    }
    const last = prevWeek(week);
    const lastRows = await lastWeekResults(last);
    const { data: payouts } = await db.from('payouts').select('week_start,rank,name,amount,tx,created_at').order('created_at', { ascending: false }).limit(30);
    return json(200, {
      week, rows: boardCache.rows.slice(0, 50).map(pub),
      last: { week: last, rows: lastRows.map((r: any) => pub({ ...r, mcap_now: r.mcap_end }, r.rank - 1)) },
      payouts: payouts || [],
    });
  }

  if (action === 'coin') {
    const mint = String(new URL(req.url).searchParams.get('mint') || '');
    if (!MINT_RE.test(mint)) return json(400, { error: 'Not a coin address.' });
    const c = await coinInfo(mint);
    return json(200, { coin: c }, { 'cache-control': 'public, max-age=15' });
  }

  if (action === 'trending') {
    return json(200, { coins: await trending() }, { 'cache-control': 'public, max-age=30' });
  }

  if (action === 'admin') {
    const key = Deno.env.get('ADMIN_KEY');
    if (!key) return json(503, { error: 'Admin key is not set up yet.' });
    if ((req.headers.get('x-admin-key') || '') !== key) return json(401, { error: 'Wrong key.' });
    const week = weekStart(); const last = prevWeek(week);
    if (req.method === 'POST') {
      const w = String(body.week || ''); const rank = Number(body.rank); const tx = String(body.tx || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(w) || !(rank >= 1 && rank <= 10) || !tx) return json(400, { error: 'Week, rank and tx are needed.' });
      const { error } = await db.from('payouts').upsert({ week_start: w, rank, name: String(body.name || ''), amount: String(body.amount || ''), tx }, { onConflict: 'week_start,rank' });
      return error ? json(500, { error: error.message }) : json(200, { ok: true });
    }
    const lastRows = await lastWeekResults(last);
    const liveRows = (await computeBoard(week)).slice(0, 10);
    const ids = [...new Set([...lastRows, ...liveRows].map((r: any) => r.user_id))];
    const { data: profs } = ids.length ? await db.from('profiles').select('id,payout_wallet').in('id', ids) : { data: [] as any[] };
    const wallet = Object.fromEntries((profs || []).map((p: any) => [p.id, p.payout_wallet]));
    const { data: paid } = await db.from('payouts').select('*').in('week_start', [last, week]);
    const add = (rows: any[]) => rows.map((r, i) => ({ ...pub({ ...r, mcap_now: r.mcap_now ?? r.mcap_end }, (r.rank ?? i + 1) - 1), wallet: wallet[r.user_id] || null }));
    return json(200, { last: { week: last, rows: add(lastRows) }, current: { week, rows: add(liveRows) }, payouts: paid || [] });
  }

  // everything below needs a signed-in (anonymous) user
  const user = await userFrom(req);
  if (!user) return json(401, { error: 'Your session expired. Refresh the page.' });

  if (action === 'profile') {
    const current = await profileOf(user.id);
    if (req.method === 'GET') return json(200, { profile: current || null });
    const update: Record<string, unknown> = {};
    if (body.name !== undefined) {
      const name = String(body.name).trim();
      const problem = nameProblem(name);
      if (problem) return json(400, { error: problem });
      update.name = name;
    } else if (!current) return json(400, { error: 'Pick a name first.' });
    if (body.wallet !== undefined) {
      const w = String(body.wallet).trim();
      if (w && !MINT_RE.test(w)) return json(400, { error: 'That is not a Solana address. Paste a public wallet address.' });
      update.payout_wallet = w || null;
    }
    const q = current
      ? db.from('profiles').update(update).eq('id', user.id)
      : db.from('profiles').insert({ id: user.id, ...update });
    const { data, error } = await q.select('id,name,payout_wallet,muted_until').single();
    if (error) return json(error.code === '23505' ? 409 : 500, { error: error.code === '23505' ? 'That name is taken. Try another one.' : 'Could not save. Try again.' });
    return json(200, { profile: data });
  }

  if (action === 'send') {
    const p = await profileOf(user.id);
    if (!p) return json(400, { error: 'Pick a name first.' });
    if (muted(p)) return json(403, { error: MUTED_MSG });
    const text = String(body.text || '').trim();
    if (!text) return json(400, { error: 'Write something first.' });
    if (text.length > 400) return json(400, { error: 'Keep it under 400 characters.' });
    const flag = checkText(text);
    if (flag) return json(422, { error: flag, blocked: true });
    const { data: ok } = await db.rpc('pit_touch', { p_uid: user.id });
    if (ok === false) return json(429, { error: 'Slow down a little.' });

    if (body.match_id) {
      const { data: m } = await db.from('matches').select('id,a,b,ended_at').eq('id', body.match_id).maybeSingle();
      if (!m || (m.a !== user.id && m.b !== user.id)) return json(404, { error: 'That chat is gone.' });
      if (m.ended_at) return json(410, { error: 'This chat has ended.' });
      const { error } = await db.from('dm_messages').insert({ match_id: m.id, user_id: user.id, name: p.name, body: text });
      return error ? json(500, { error: 'Could not send. Try again.' }) : json(200, { ok: true });
    }
    const room = String(body.room || 'floor');
    if (room !== 'floor' && !MINT_RE.test(room)) return json(400, { error: 'Unknown room.' });
    const { error } = await db.from('messages').insert({ room, user_id: user.id, name: p.name, body: text, kind: 'msg' });
    return error ? json(500, { error: 'Could not send. Try again.' }) : json(200, { ok: true });
  }

  if (action === 'call') {
    const p = await profileOf(user.id);
    if (!p) return json(400, { error: 'Pick a name first.' });
    if (muted(p)) return json(403, { error: MUTED_MSG });
    const mint = String(body.mint || '');
    if (!MINT_RE.test(mint)) return json(400, { error: 'Open a coin pit to make a call.' });
    const coin = await coinInfo(mint);
    if (!coin?.mcap) return json(404, { error: "Couldn't get this coin's market cap yet. Try again in a minute." });
    const MIN = 10000;
    if (coin.mcap < MIN) return json(400, { error: `Calls open at $10K market cap. This coin is at $${Math.round(coin.mcap).toLocaleString('en-US')}.` });
    const { data: call, error } = await db.from('calls').insert({
      user_id: user.id, name: p.name, mint, symbol: coin.symbol, coin_name: coin.name, image: coin.image,
      mcap_at_call: coin.mcap, price_at_call: coin.price, week_start: weekStart(),
    }).select('*').single();
    if (error) return json(error.code === '23505' ? 409 : 500, { error: error.code === '23505' ? 'You already called this coin this week.' : 'Could not save the call. Try again.' });
    await db.from('messages').insert({ room: mint, user_id: user.id, name: p.name, kind: 'call', body: null, call_id: call.id, call_mcap: coin.mcap, call_symbol: coin.symbol });
    boardCache = null;
    return json(200, { call });
  }

  if (action === 'match') {
    const openMatch = async () => {
      const { data } = await db.from('matches').select('*').or(`a.eq.${user.id},b.eq.${user.id}`).is('ended_at', null).order('created_at', { ascending: false }).limit(1);
      return data?.[0] || null;
    };
    const view = (m: any) => ({ id: m.id, partner: m.a === user.id ? m.b_name : m.a_name, mint: m.mint, created_at: m.created_at });
    const step = body.action || (req.method === 'GET' ? 'status' : '');

    if (step === 'status') {
      const m = await openMatch();
      if (m) return json(200, { status: 'matched', match: view(m) });
      const { data: row } = await db.from('match_queue').select('*').eq('user_id', user.id).maybeSingle();
      if (!row) return json(200, { status: 'idle' });
      const { data } = await db.rpc('pit_match', { p_uid: user.id, p_name: row.name, p_mode: row.mode, p_mint: row.mint });
      if (data?.status === 'matched') { const m2 = await openMatch(); if (m2) return json(200, { status: 'matched', match: view(m2) }); }
      return json(200, { status: 'waiting' });
    }
    if (step === 'cancel') { await db.from('match_queue').delete().eq('user_id', user.id); return json(200, { status: 'idle' }); }
    if (step === 'leave') {
      const m = await openMatch();
      if (m) await db.from('matches').update({ ended_at: new Date().toISOString(), ended_by: user.id }).eq('id', m.id).is('ended_at', null);
      return json(200, { status: 'idle' });
    }
    if (step === 'join') {
      const p = await profileOf(user.id);
      if (!p) return json(400, { error: 'Pick a name first.' });
      if (muted(p)) return json(403, { error: MUTED_MSG });
      const mode = body.mode === 'coin' ? 'coin' : 'any';
      const mint = mode === 'coin' ? String(body.mint || '') : null;
      if (mode === 'coin' && !MINT_RE.test(mint!)) return json(400, { error: 'Open a coin pit to match on that coin.' });
      const { data, error } = await db.rpc('pit_match', { p_uid: user.id, p_name: p.name, p_mode: mode, p_mint: mint });
      if (error) return json(500, { error: 'Matching failed. Try again.' });
      if (data?.status === 'matched') { const m = await openMatch(); if (m) return json(200, { status: 'matched', match: view(m) }); }
      return json(200, { status: 'waiting' });
    }
    return json(400, { error: 'Unknown action.' });
  }

  if (action === 'report') {
    const target = String(body.user_id || '');
    if (!/^[0-9a-f-]{36}$/i.test(target) || target === user.id) return json(400, { error: 'Nothing to report.' });
    await db.from('reports').upsert({ reporter: user.id, target, message_id: body.message_id || null, created_at: new Date().toISOString() }, { onConflict: 'reporter,target' });
    const since = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const { count } = await db.from('reports').select('reporter', { count: 'exact', head: true }).eq('target', target).gte('created_at', since);
    if ((count || 0) >= 3) await db.from('profiles').update({ muted_until: new Date(Date.now() + 60 * 60 * 1000).toISOString() }).eq('id', target);
    return json(200, { ok: true });
  }

  return json(404, { error: 'Not found.' });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const parts = new URL(req.url).pathname.split('/').filter(Boolean);
  const i = parts.lastIndexOf('api');
  const action = parts[i + 1] || '';
  try {
    return await route(req, action);
  } catch (e) {
    console.error(action, e);
    return json(500, { error: 'Something went wrong. Try again.' });
  }
});
