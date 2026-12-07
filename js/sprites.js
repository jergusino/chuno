// Pixel sprites and textures, drawn once at boot into tiny canvases.
// Pieces are lathe profiles shaded like turned wood/ivory, so a flat sprite reads as 3D.

const W = 17;          // sprite body width (odd, so there is a centre column)
const H = 30;          // sprite body height (tallest piece is the king)
const CX = 8.5;        // centre line
const L = norm([-0.55, -0.62, 0.56]); // light from upper left, toward viewer

function norm(v) { const m = Math.hypot(...v); return v.map((x) => x / m); }
function rng(seed) { let s = seed % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

// Row profiles, top to bottom: [halfWidth, tag]. Tags: g = gilded trim, c = collar groove.
const P = (s) => s.trim().split(/\s+/).map((t) => { const m = t.match(/^([\d.]+)([gc]?)$/); return [Number(m[1]), m[2]]; });
const BASE = '4.5 5 5.5c 6.5 7 7 6.5';
const PROFILES = {
  p: P(`2 3 3.5 3.5 3.5 3 2 3.5c 2.5 2.5 2.5 3 3 3.5 4 ${BASE}`),
  r: P(`5g 5g 5 4.5c 3.5 3.5 3.5 3.5 3.5 3.5 3.5 3.5 3.5 4 4 4.5 ${BASE}`),
  b: P(`1g 1.5 2.5 3 3.5 3.5 3.5 3 2.5 2 3.5c 2.5 2.5 2.5 2.5 3 3 3.5 4 ${BASE}`),
  q: P(`1g 1g 4.5g 5g 4.5 4 3.5 3 2.5 2.5 4c 2.5 2.5 2.5 2.5 3 3 3.5 4 4.5 ${BASE}`),
  k: P(`.6g 2.5g .6g .6g 3.5 4.5 4.5 4 3.5 3 2.5 2.5 4.5c 2.5 2.5 2.5 2.5 3 3 3.5 4 4.5 ${BASE}`),
};
// The knight is not round: hand-drawn mask, facing left.
const KNIGHT = `
......##.........
.....####........
....#######......
...#########.....
..###########....
.#############...
###############..
#######.#######..
####.....######..
.##.....#######..
.......#######...
......#######....
......#######....
.....########....
.....#########...
....##########...
`;
const KNIGHT_MASK = KNIGHT.trim().split('\n');

const PAL = {
  w: { line: '#24150d', body: ['#6e5038', '#a5835c', '#d6bb8e', '#f3e2bd', '#fffaee'], trim: ['#5e3f0e', '#9c7018', '#d9a62c', '#ffe07a', '#fff6c8'] },
  b: { line: '#07050a', body: ['#140e12', '#271c22', '#3f2f37', '#665059', '#a58a92'], trim: ['#3a0a10', '#6e1519', '#a82a26', '#e0584a', '#ffb0a0'] },
};
const BAYER = [[-0.05, 0.02], [0.04, -0.02]];

function shadeLevel(nx, ny, x, y) {
  const nz = Math.sqrt(Math.max(0.05, 1 - nx * nx - ny * ny));
  const i = nx * L[0] + ny * L[1] + nz * L[2] + BAYER[y & 1][x & 1];
  return i < 0.12 ? 0 : i < 0.42 ? 1 : i < 0.72 ? 2 : i < 0.93 ? 3 : 4;
}

// Build a grid of palette indices: null = empty, 'L' = outline, [tone, level].
function bodyGrid(type) {
  const g = Array.from({ length: H }, () => Array(W).fill(null));
  if (type === 'n') {
    const rows = [...KNIGHT_MASK, ...PROFILES.p.slice(-7).map(([hw]) => hw)];
    const top = H - rows.length;
    rows.forEach((row, ri) => {
      const y = top + ri;
      let cells = [];
      if (typeof row === 'string') cells = [...row].map((ch, x) => (ch === '#' ? x : -1)).filter((x) => x >= 0);
      else for (let x = 0; x < W; x++) if (Math.abs(x + 0.5 - CX) < row) cells.push(x);
      if (!cells.length) return;
      const l = cells[0], r = cells[cells.length - 1], cx = (l + r + 1) / 2, hw = Math.max(1, (r - l + 1) / 2);
      for (const x of cells) {
        const nx = Math.max(-0.95, Math.min(0.95, (x + 0.5 - cx) / hw));
        let lv = shadeLevel(nx, ri < 3 ? -0.5 : 0, x, y);
        if (typeof row !== 'string' && ri === rows.length - 5) lv = Math.max(0, lv - 1);
        g[y][x] = ['body', lv];
      }
    });
    g[top + 4][5] = 'L'; // eye
    g[top + 1][6] = ['body', 4]; // ear glint
    return g;
  }
  const prof = PROFILES[type];
  const top = H - prof.length;
  prof.forEach(([hw, tag], ri) => {
    const y = top + ri;
    const up = (prof[ri - 1] || prof[ri])[0], dn = (prof[ri + 1] || prof[ri])[0];
    const ny = Math.max(-0.7, Math.min(0.7, -(dn - up) * 0.45));
    for (let x = 0; x < W; x++) {
      const d = x + 0.5 - CX;
      if (Math.abs(d) >= hw) continue;
      let lv = shadeLevel(Math.max(-0.95, Math.min(0.95, d / hw)), ny, x, y);
      if (tag === 'c') lv = Math.max(0, lv - 1);
      if (ri === prof.length - 1) lv = Math.max(0, lv - 1);
      g[y][x] = [tag === 'g' ? 'trim' : 'body', lv];
    }
  });
  // carved details
  if (type === 'r') for (let y = top; y < top + 2; y++) for (let x = 0; x < W; x++) if (g[y][x] && Math.floor((x - 4) / 2) % 2 === 1) g[y][x] = null;
  if (type === 'b') for (let i = 0; i < 4; i++) { const y = top + 3 + i, x = 10 - i; if (g[y][x]) g[y][x] = 'L'; }
  if (type === 'q') for (const x of [4, 6, 10, 12]) if (g[top + 2][x]) g[top + 2][x] = null;
  if (type === 'k') { g[top + 5][8] = ['trim', 3]; g[top + 6][8] = ['trim', 2]; }
  return g;
}

function draw(grid, pal, flip) {
  const c = document.createElement('canvas');
  c.width = W + 2; c.height = H + 2;
  const x2d = c.getContext('2d');
  const filled = (x, y) => y >= 0 && y < H && x >= 0 && x < W && grid[y][x] !== null;
  for (let y = -1; y <= H; y++) for (let x = -1; x <= W; x++) {
    const v = filled(x, y) ? grid[y][x] : null;
    let col = null;
    if (v === 'L') col = pal.line;
    else if (v) col = pal[v[0]][v[1]];
    else if (filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1)) col = pal.line;
    if (!col) continue;
    x2d.fillStyle = col;
    x2d.fillRect((flip ? W - 1 - x : x) + 1, y + 1, 1, 1);
  }
  return c.toDataURL();
}

// ---------- textures ----------
function tex(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  return `url(${c.toDataURL()})`;
}
function speckle(base, dots, seed, amount) {
  return (g, w, h) => {
    const r = rng(seed);
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < w * h * amount; i++) { g.fillStyle = dots[Math.floor(r() * dots.length)]; g.fillRect(Math.floor(r() * w), Math.floor(r() * h), 1, 1); }
  };
}
function planks(g, w, h) {
  const r = rng(7);
  const tones = ['#5b3a22', '#4e301c', '#63412a', '#553620'];
  const ph = 12;
  for (let p = 0; p < h / ph; p++) {
    const y0 = p * ph, base = tones[p % tones.length];
    g.fillStyle = base; g.fillRect(0, y0, w, ph);
    for (let k = 0; k < 14; k++) { // grain streaks
      const y = y0 + 1 + Math.floor(r() * (ph - 2)), x = Math.floor(r() * w), len = 4 + Math.floor(r() * 14);
      g.fillStyle = r() < 0.6 ? '#3e2716' : '#6e4b31'; g.fillRect(x, y, len, 1);
    }
    g.fillStyle = '#241509'; g.fillRect(0, y0 + ph - 1, w, 1); // seam
    g.fillStyle = '#7a5537'; g.fillRect(0, y0, w, 1); // top lip catches light
    const jx = (p * 23 + 9) % w; g.fillStyle = '#241509'; g.fillRect(jx, y0, 1, ph); // butt joint
    if (p % 2) { const kx = Math.floor(r() * (w - 4)), ky = y0 + 4; g.fillStyle = '#2f1d10'; g.fillRect(kx, ky, 3, 2); g.fillStyle = '#6e4b31'; g.fillRect(kx - 1, ky - 1, 5, 1); }
  }
}

function candle() {
  const c = document.createElement('canvas');
  c.width = 12; c.height = 30;
  const g = c.getContext('2d');
  const px = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  px(4, 6, 4, 17, '#e9dcbc'); px(4, 6, 1, 17, '#fff6dc'); px(7, 6, 1, 17, '#b9a57e'); // wax
  px(3, 9, 1, 4, '#e9dcbc'); px(3, 13, 1, 1, '#b9a57e'); // drip
  px(5, 4, 1, 2, '#24150d'); // wick
  px(1, 23, 10, 2, '#9c7018'); px(0, 25, 12, 3, '#d9a62c'); px(0, 25, 12, 1, '#ffe07a'); px(0, 28, 12, 1, '#5e3f0e'); // brass dish
  return `url(${c.toDataURL()})`;
}

export function installSprites(root = document.documentElement) {
  const s = root.style;
  for (const side of ['w', 'b']) for (const t of ['k', 'q', 'r', 'b', 'n', 'p']) {
    s.setProperty(`--s-${side}${t}`, `url(${draw(bodyGrid(t), PAL[side], side === 'b' && t === 'n')})`);
  }
  s.setProperty('--t-wood', tex(48, 48, planks));
  s.setProperty('--t-lime', tex(16, 16, speckle('#d4c39a', ['#c6b48a', '#e0d1ac', '#bba982', '#cdbb92'], 3, 0.35)));
  s.setProperty('--t-slate', tex(16, 16, speckle('#606a76', ['#545d68', '#6d7884', '#4b535d', '#68727e'], 5, 0.35)));
  s.setProperty('--t-parch', tex(24, 24, speckle('#e6d3a8', ['#dcc595', '#efe0bb', '#d3ba88'], 11, 0.25)));
  s.setProperty('--t-cloth', tex(8, 8, (g) => { g.fillStyle = '#6a1418'; g.fillRect(0, 0, 8, 8); g.fillStyle = '#7f1c1f'; for (let i = 0; i < 8; i += 2) g.fillRect(i, i, 2, 2); g.fillStyle = '#c99a32'; g.fillRect(3, 3, 2, 2); }));
  s.setProperty('--t-candle', candle());
}
