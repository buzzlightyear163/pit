// Pixel art: the PIT megaphone, the two bubbles, and avatars built from a name.

function grid(W, H) { return Array.from({ length: H }, () => Array(W).fill(null)); }

function megaphoneGrid() {
  const W = 26, H = 20, g = grid(W, H);
  const set = (x, y, c) => { if (x >= 0 && x < W && y >= 0 && y < H) g[y][x] = c; };
  for (let x = 7; x <= 17; x++) {
    const t = (x - 7) / 10, top = Math.round(7 - t * 6), bot = Math.round(12 + t * 6);
    for (let y = top; y <= bot; y++) {
      let c = 'v';
      if (y === top || y === bot) c = 'o'; else if (y === top + 1) c = 'l'; else if (y >= bot - 2) c = 'd';
      set(x, y, c);
    }
    if (x >= 9 && x <= 13) set(x, top + 2, 'w');
  }
  for (let y = 0; y <= 19; y++) set(18, y, (y === 0 || y === 19) ? 'o' : 'l');
  for (let y = 1; y <= 18; y++) set(19, y, (y === 1 || y === 18) ? 'o' : 'd');
  for (let y = 2; y <= 17; y++) set(20, y, 'o');
  set(18, 3, 'w'); set(18, 4, 'w');
  for (let x = 3; x <= 6; x++) for (let y = 8; y <= 11; y++) set(x, y, (y === 8 || y === 11 || x === 3) ? 'o' : 'd');
  set(2, 9, 'o'); set(2, 10, 'o');
  for (let y = 14; y <= 18; y++) { set(9, y, 'o'); set(10, y, y === 18 ? 'o' : 'v'); set(11, y, 'o'); }
  [[22, 7], [23, 8], [23, 9], [23, 10], [23, 11], [22, 12]].forEach(([x, y]) => set(x, y, 's'));
  [[24, 4], [25, 5], [25, 6], [25, 7], [25, 12], [25, 13], [25, 14], [24, 15]].forEach(([x, y]) => set(x, y, 's'));
  return g;
}

function bubblesGrid() {
  const W = 24, H = 18, g = grid(W, H);
  const set = (x, y, c) => { if (x >= 0 && x < W && y >= 0 && y < H) g[y][x] = c; };
  const box = (x0, y0, w, h, fill, tailLeft) => {
    for (let x = x0; x < x0 + w; x++) for (let y = y0; y < y0 + h; y++) {
      const edge = x === x0 || x === x0 + w - 1 || y === y0 || y === y0 + h - 1;
      const corner = (x === x0 || x === x0 + w - 1) && (y === y0 || y === y0 + h - 1);
      if (corner) continue;
      set(x, y, edge ? 'o' : fill);
    }
    const tx = tailLeft ? x0 + 2 : x0 + w - 3;
    set(tx, y0 + h, 'o'); set(tx + (tailLeft ? -1 : 1), y0 + h + 1, 'o');
  };
  box(8, 1, 15, 9, 'l', false);
  box(1, 6, 14, 9, 'v', true);
  [4, 7, 10].forEach(x => { set(x, 10, 'w'); set(x + 1, 10, 'w'); });
  return g;
}

const FILL = { o: 'var(--px-out)', v: 'var(--accent)', l: 'var(--accent-light)', d: 'var(--accent-shadow)', w: '#ffffff', s: 'var(--accent-deep)' };

function rects(g) {
  let s = '';
  g.forEach((row, y) => row.forEach((c, x) => { if (c) s += `<rect x="${x}" y="${y}" width="1.02" height="1.02" style="fill:${FILL[c]}"/>`; }));
  return s;
}

const MEGA = rects(megaphoneGrid());
const SPARKS = [[-1, 1], [3, -1], [0, 17], [22, 1]].map(([x, y], i) =>
  `<g style="fill:${i % 2 ? 'var(--accent)' : 'var(--px-out)'}"><rect x="${x}" y="${y - 1}" width="1" height="3"/><rect x="${x - 1}" y="${y}" width="3" height="1"/></g>`).join('');

export function megaphone(cls = '', sparkles = false) {
  return `<svg class="${cls}" viewBox="${sparkles ? '-2 -2 30 24' : '0 0 26 20'}" shape-rendering="crispEdges" aria-hidden="true">${sparkles ? SPARKS : ''}${MEGA}</svg>`;
}
export function bubbles(cls = '') {
  return `<svg class="${cls}" viewBox="0 0 24 18" shape-rendering="crispEdges" aria-hidden="true">${rects(bubblesGrid())}</svg>`;
}

const JACKETS = ['#F3B7A5', '#B7D8C6', '#C9BEF7', '#F6D08E', '#A9C8F2', '#F2B4CF', '#C8D59A', '#E6C3A1'];
function hash(s) { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
const avatarCache = new Map();
export function avatar(name) {
  const key = String(name || 'you').toLowerCase();
  if (avatarCache.has(key)) return avatarCache.get(key);
  const h = hash(key), bg = JACKETS[h % JACKETS.length];
  let r = '';
  for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) {
    if ((h >> (y * 3 + x)) & 1) {
      r += `<rect x="${x + 1.5}" y="${y + 1.5}" width="1" height="1"/>`;
      if (x < 2) r += `<rect x="${5.5 - x}" y="${y + 1.5}" width="1" height="1"/>`;
    }
  }
  const svg = `<svg viewBox="0 0 8 8" shape-rendering="crispEdges" aria-hidden="true"><rect width="8" height="8" fill="${bg}"/><g fill="rgba(31,29,36,.78)">${r}</g></svg>`;
  avatarCache.set(key, svg);
  return svg;
}
