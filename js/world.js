// Dünya verisi: yükseklik haritası, yollar, zemin türleri, ağaç ve kaya yerleşimi. Çizim içermez.
import { noise, fbm, ridged, rng, clamp, lerp, smooth, pause } from './util.js';
export const N = 1536, CELL = 2, SIZE = N * CELL, HALF = SIZE / 2;
export const DN = 256, DSIZE = 32;          // ince pürüz karosu: 256 örnek, 32 m
export const PLAY_R = 1230;

const LAKES0 = [{ x: -300, z: 210, r: 205, bed: -6.5 }, { x: 690, z: -520, r: 120, bed: -5 }];
const RIVER0 = [[-180, 120], [-40, 20], [70, 10], [170, -90], [290, -120], [390, -250], [520, -330], [640, -460]];
const LOOP0 = [[40, -330], [210, -250], [330, -30], [300, 170], [430, 330], [390, 560], [180, 690], [-60, 600], [-230, 560], [-470, 620],
  [-690, 480], [-720, 220], [-620, -20], [-680, -260], [-520, -470], [-300, -420], [-130, -520], [0, -470]];
const CLIMB = [[300, 170], [520, 120], [700, 190], [830, 40], [800, -160], [600, -180], [480, -60], [330, -30]];
const RIDGE = [[-60, 600], [-40, 780], [-220, 900], [-480, 860], [-560, 730], [-470, 620]];
export const MAPS = [
  { name: 'Dağ ve orman', note: 'Dere geçişleri, göl, orman ve tepeler', lakes: LAKES0, river: RIVER0, trails: [LOOP0, CLIMB, RIDGE] },
  { name: 'Çöl ve kanyon', note: 'Kumullar, dar kanyon, kumtaşı masalar ve vaha', desert: true, lakes: [{ x: -390, z: 330, r: 62, bed: -2.6 }], river: [],
    trails: [[[60, -260], [240, -330], [420, -300], [560, -160], [620, 40], [560, 240], [380, 330], [230, 470], [20, 520], [-180, 440], [-400, 500], [-600, 360], [-640, 140], [-560, -80], [-620, -300], [-440, -460], [-240, -400], [-90, -300]],
      [[560, 240], [740, 300], [870, 160], [850, -40], [720, -140], [560, -160]], [[20, 520], [60, 700], [-120, 860], [-380, 840], [-540, 680], [-400, 500]]] }
];

function spline(pts, closed, step) {
  const out = [], n = pts.length, seg = closed ? n : n - 1;
  const at = i => closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)];
  for (let i = 0; i < seg; i++) {
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
    const k = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step);
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t, p = [0, 0];
      for (let q = 0; q < 2; q++) p[q] = .5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3);
      // yolu doğal kıvrımlarla boz
      const w = closed ? 1 : smooth(0, 40, Math.min(out.length, 1e9)) * 1;
      out.push([p[0] + noise(p[0] / 60, p[1] / 60) * 9 * w, p[1] + noise(p[0] / 60 + 40, p[1] / 60) * 9 * w]);
    }
  }
  return out;
}

export class World {
  constructor() {
    this.map = 0; this.M = MAPS[0]; this.rut = new Map();
    this.H = new Float32Array(N * N);
    this.splat = new Uint8Array(N * N * 4);   // r yol, g çamur, b kaya, a kum
    this.nrm = new Uint8Array(N * N * 4);     // rg normal.xz, b ince nem, a orman
    this.D = new Float32Array(DN * DN);
    this.season = null; this.water = 0; this.frozen = false;
    this.grid = new Map(); this.pack = new Map(); this.wetK = 0; this.fresh = 0; this.trees = []; this.rocks = [];
  }
  // Çöl: kumullar, basamaklı kumtaşı masalar, çevrede yüksek kayalıklar
  desertHeight(x, z) {
    let h = 13 + fbm(x / 420 + 9, z / 420, 3) * 12 + fbm(x / 90, z / 90 + 4, 3) * 3.2;
    const du = this.duneK(x, z); if (du > 0) { const a = x * .82 + z * .57 + 46 * noise(x / 150, z / 150 + 3), p = a / 74 - Math.floor(a / 74), w = p < .7 ? smooth(0, .7, p) : 1 - smooth(.7, 1, p); h += du * w * (5.5 + 6 * clamp(noise(x / 210 + 6, z / 210) + .35, 0, 1)); }
    const n = fbm(x / 330 + 21, z / 330 + 5, 4) + .05 * noise(x / 37, z / 37), k = smooth(60, -90, z + 60 * noise(x / 190, 4)) * .9 + smooth(430, 600, x) * .9, m = clamp(k, 0, 1);
    h += m * (smooth(-.10, -.055, n) * 21 + smooth(.03, .07, n) * 18 + smooth(.16, .20, n) * 22);
    const r = Math.hypot(x, z) + 50 * noise(x / 200, z / 200), e = smooth(1120, 1420, r); if (e > 0) { const q = 60 + ridged(x / 360, z / 360, 4) * 190, t = q / 34, f = t - Math.floor(t); h += e * (Math.floor(t) + smooth(.25, .6, f)) * 34; }
    h = h < 9 ? 3 + 6 * Math.exp((h - 9) / 6) : h; for (const L of this.M.lakes) { const d = Math.hypot(x - L.x, z - L.z) / (L.r * (1 + .25 * noise(x / 60 + 3, z / 60))); h = lerp(h, L.bed, smooth(1.9, .6, d)); }
    return h;
  }
  duneK(x, z) { return smooth(-40, 160, z + 70 * noise(x / 230, z / 230 + 2)) * smooth(620, 470, x); }
  baseHeight(x, z) {
    if (this.M.desert) return this.desertHeight(x, z);
    const wx = x + 60 * noise(x / 310, z / 310 + 7), wz = z + 60 * noise(x / 310 + 13, z / 310);
    let h = 19 + fbm(wx / 480, wz / 480, 4) * 52 + fbm(x / 120 + 31, z / 120, 4) * 11;
    const hill = smooth(380, 60, Math.hypot(x - 720, z - 20)); h += hill * 62;
    const hill2 = smooth(330, 40, Math.hypot(x + 330, z - 930)); h += hill2 * 48;
    const r = Math.hypot(x, z) + 50 * noise(x / 200, z / 200);
    const e = smooth(1130, 1500, r);
    if (e > 0) h += e * (90 + ridged(x / 330, z / 330, 5) * 260);
    h = h < 9 ? 3 + 6 * Math.exp((h - 9) / 6) : h;
    for (const L of this.M.lakes) {
      const d = Math.hypot(x - L.x, z - L.z) / (L.r * (1 + .3 * noise(x / 110 + 3, z / 110)));
      h = lerp(h, L.bed, smooth(1.75, .55, d));
    }
    return h;
  }
  async build(progress, map = 0) {
    this.map = map; this.M = MAPS[map]; this.grid.clear(); this.trees = []; this.rocks = []; this.rut.clear(); this.pack.clear(); const dz = this.M.desert, RIVER = this.M.river;
    const { H, D } = this;
    for (let j = 0; j < N; j++) {
      const z = j * CELL - HALF;
      for (let i = 0; i < N; i++) H[j * N + i] = this.baseHeight(i * CELL - HALF, z);
      if (j % 128 === 0) { progress(j / N * .5); await pause(); }
    }
    const raster = (pts, R, fn) => {
      for (let k = 0; k < pts.length; k++) {
        const [x, z] = pts[k], gi = (x + HALF) / CELL, gj = (z + HALF) / CELL, gr = R / CELL;
        for (let j = Math.max(0, Math.ceil(gj - gr)); j <= Math.min(N - 1, gj + gr); j++)
          for (let i = Math.max(0, Math.ceil(gi - gr)); i <= Math.min(N - 1, gi + gr); i++) {
            const d = Math.hypot(i - gi, j - gj) * CELL; if (d < R) fn(j * N + i, d, k);
          }
      }
    };
    // dere yatağı
    const riv = RIVER.length ? spline(RIVER, false, 2) : [], rd = new Float32Array(N * N).fill(1e3);
    this.river = riv; raster(riv, 62, (c, d) => { if (d < rd[c]) rd[c] = d; });
    for (let c = 0; c < N * N; c++) if (rd[c] < 62) H[c] = lerp(H[c], Math.min(H[c], -1.25), smooth(60, 5, rd[c]));
    progress(.56); await pause();
    // yollar: profil çıkar, yumuşat, araziye işle
    this.trails = this.M.trails.map((t, i) => spline(t, i === 0, 1.5));
    const td = new Float32Array(N * N).fill(1e3);
    for (let t = 0; t < 3; t++) {
      const pts = this.trails[t], n = pts.length, closed = t === 0;
      let h = pts.map(p => Math.max(this.macro(p[0], p[1]), -.35)); if (dz && t === 0) h = h.map((v, i) => pts[i][1] < 60 || pts[i][0] > 430 ? Math.min(v, 15 + 5 * noise(pts[i][0] / 120, pts[i][1] / 120)) : Math.max(v, .6)); // yol kanyonun tabanında kalır
      for (let pass = 0; pass < (dz ? 14 : 3); pass++) {
        const o = h.slice(), W = 9;
        for (let i = 0; i < n; i++) {
          let s = 0, c = 0;
          for (let k = -W; k <= W; k++) { const q = closed ? (i + k + n) % n : i + k; if (q >= 0 && q < n) { s += o[q]; c++; } }
          if (closed || (i > W && i < n - W)) h[i] = s / c;
        }
      }
      // dere geçişleri: yol suya iner (sığ geçit)
      h = h.map((v, i) => lerp(v, Math.min(v, -.42), smooth(40, 7, rd[this.cell(pts[i][0], pts[i][1])])));
      // eğimi sınırla: yol en çok ~%25 tırmanır, gerekirse yamacı yarar
      const g = (i, j) => Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]) * .25;
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 1; i < n; i++) h[i] = Math.min(h[i], h[i - 1] + g(i, i - 1));
        if (closed) h[0] = Math.min(h[0], h[n - 1] + g(0, n - 1));
        for (let i = n - 2; i >= 0; i--) h[i] = Math.min(h[i], h[i + 1] + g(i, i + 1));
        if (closed) h[n - 1] = Math.min(h[n - 1], h[0] + g(0, n - 1));
      }
      for (let pass = 0; pass < 2; pass++) { const o = h.slice(); for (let i = 4; i < n - 4; i++) { let s = 0; for (let k = -4; k <= 4; k++) s += o[i + k]; h[i] = s / 9; } }
      pts.forEach((p, i) => p[2] = h[i]);
      const best = new Float32Array(N * N).fill(1e3), th = new Float32Array(N * N);
      raster(pts, 30, (c, d, k) => { if (d < best[c]) { best[c] = d; th[c] = h[k]; } });
      for (let c = 0; c < N * N; c++) if (best[c] < 30) {
        H[c] = lerp(th[c], H[c], smooth(dz ? 4.2 : 3.2, dz ? 8 + clamp(Math.abs(H[c] - th[c]) * .62, 0, 20) : 13 + clamp(Math.abs(H[c] - th[c]) * 1.6, 0, 16), best[c])); if (best[c] < td[c]) td[c] = best[c];
      }
      progress(.6 + t * .05); await pause();
    }
    // ince pürüz (döşenebilir)
    for (let j = 0; j < DN; j++) for (let i = 0; i < DN; i++) {
      const u = i / DN, v = j / DN; let s = 0, a = .55, f = 8;
      for (let o = 0; o < 4; o++) { s += a * noise(u * f + o * 8, v * f, f); f *= 2; a *= .5; }
      D[j * DN + i] = s;
    }
    // zemin türleri ve normaller
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const c = j * N + i, x = i * CELL - HALF, z = j * CELL - HALF, h = H[c];
        const sx = (H[j * N + Math.min(N - 1, i + 1)] - H[j * N + Math.max(0, i - 1)]) / (2 * CELL);
        const sz = (H[Math.min(N - 1, j + 1) * N + i] - H[Math.max(0, j - 1) * N + i]) / (2 * CELL);
        const sl = Math.hypot(sx, sz), il = 1 / Math.sqrt(1 + sl * sl);
        const trail = smooth(4.6, 2.2, td[c]);
        const n1 = noise(x / 38, z / 38), n2 = noise(x / 13 + 9, z / 13);
        let mud = smooth(.22, .5, n1 + n2 * .3) * (trail * .95 + (1 - trail) * .35) * smooth(.4, .15, sl);
        mud = Math.max(mud, smooth(3.2, 1.2, h) * smooth(-.6, .6, h) * smooth(.1, .4, n1 + .25) * .8);
        const rock = smooth(.6, .95, sl + n2 * .16 + smooth(90, 220, h) * .4) * (1 - trail * .8);
        const sand = smooth(1.9, .7, h + n2 * .5) * (1 - rock);
        if (dz) { const du = this.duneK(x, z), s2 = clamp(Math.max(du * 1.15, smooth(.05, .35, n1 + .1)) * (1 - rock), 0, 1) * (trail > .5 ? .55 : 1), wetK = smooth(2.4, 1.1, h); this.splat.set([trail * 255, wetK * .8 * 255, rock * (1 - du * .9) * 255, s2 * 255], c * 4); let f = 0; for (const L of this.M.lakes) f = Math.max(f, smooth(L.r * 1.9, L.r * 1.1, Math.hypot(x - L.x, z - L.z))); this.nrm.set([(-sx * il * .5 + .5) * 255, (-sz * il * .5 + .5) * 255, clamp(n1 * .5 + .5, 0, 1) * 255, f * 255], c * 4); continue; }
        this.splat.set([trail * 255, mud * 255, rock * 255, sand * 255], c * 4);
        const forest = smooth(-.12, .28, fbm(x / 210 + 50, z / 210, 3)) * smooth(2, 4, h) * smooth(.85, .55, sl) * smooth(5, 15, td[c]) * smooth(150, 90, h);
        this.nrm.set([(-sx * il * .5 + .5) * 255, (-sz * il * .5 + .5) * 255, clamp(n1 * .5 + .5, 0, 1) * 255, forest * 255], c * 4);
      }
      if (j % 192 === 0) { progress(.75 + j / N * .2); await pause(); }
    }
    this.td = td; this.placeObjects();
    const s = this.trails[0]; this.start = 0; void s;
    progress(1);
  }
  placeObjects() {
    const r = rng(77), st = 11, key = this.key, dz = this.M.desert;
    const put = (o, R) => {
      for (let i = Math.floor((o.x - R) / 16); i <= Math.floor((o.x + R) / 16); i++)
        for (let j = Math.floor((o.z - R) / 16); j <= Math.floor((o.z + R) / 16); j++) {
          const k = key(i, j); let a = this.grid.get(k); if (!a) this.grid.set(k, a = { t: [], r: [] }); (o.trunk ? a.t : a.r).push(o);
        }
    };
    for (let gx = -1400; gx < 1400; gx += st) for (let gz = -1400; gz < 1400; gz += st) {
      const x = gx + r() * st, z = gz + r() * st, p = r(), q = r(), w = r(), tint = r(), c = this.cell(x, z) * 4;
      if (this.td[c / 4] < 6.5 || Math.hypot(x, z) > 1400) continue;
      const f = this.nrm[c + 3] / 255, h = this.macro(x, z), rock = this.splat[c + 2] / 255;
      if (dz) { // vahada palmiye, düzlükte seyrek çalı ve tek tük kuru ağaç
        const pm = h > .5 && h < 9 && p < f * .62; if (h < .5 || rock > .5 || !(pm || p < (this.splat[c + 3] > 150 ? .035 : .16))) continue; const v = pm ? 5 : w < .04 ? 2 : 4, s = v === 5 ? .75 + r() * .5 : v === 4 ? .45 + r() * .6 : .5 + r() * .3;
        const t = { x, z, y: h - .12, s, v, rot: r() * 6.283, tint, trunk: v === 4 ? 0 : .22 * s, bend: 0 }; this.trees.push(t); if (v !== 4) put(t, 1.5); continue; }
      if (h < 2 || rock > .5) continue;
      if (p < .05 + f * .62) {
        const hi = smooth(22, 60, h) + (noise(x / 170, z / 170 + 80)) * .9;
        let v; const bush = w < .22 || (f < .08 && w < .6);
        if (bush) v = 4; else if (q < hi) v = q * 7 % 1 < .5 ? 0 : 1; else v = noise(x / 90 + 20, z / 90) > .05 ? 3 : 2;
        const s = v === 4 ? .7 + r() * .8 : .62 + r() * .62;
        const t = { x, z, y: this.macro(x, z) - .12, s, v, rot: r() * 6.283, tint, trunk: v === 4 ? 0 : [.2, .19, .27, .15][v] * s, bend: 0 };
        this.trees.push(t); if (v !== 4) put(t, 1.5);
      }
    }
    for (let i = 0; i < 5200; i++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * 1300, x = Math.cos(a) * d, z = Math.sin(a) * d, q = r(), c = this.cell(x, z);
      const h = this.macro(x, z), rk = this.splat[c * 4 + 2] / 255, dt = this.td[c]; if (h < -2.5) continue;
      const near = rk > .15 || h < 1.6 || noise(x / 70 + 5, z / 70) > .3; if ((!near && q > .12) || (dz && this.duneK(x, z) > .6 && q > .03)) continue; if (dz && Math.max(Math.abs(this.ground(x + 1.5, z) - this.ground(x - 1.5, z)), Math.abs(this.ground(x, z + 1.5) - this.ground(x, z - 1.5))) > 1.5) continue;
      let s = dt < 4 ? .1 + r() * .13 : dt < 8 ? .18 + r() * .35 : .25 + Math.pow(r(), 3) * 2.1;
      const o = { x, z, rx: s * (.8 + r() * .5), ry: s * (.55 + r() * .35), rz: s * (.8 + r() * .5), rot: r() * 6.283, v: i % 3, tint: r() };
      o.y = h - o.ry * .25; o.c = Math.cos(o.rot); o.s = Math.sin(o.rot); this.rocks.push(o); put(o, s * 1.3);
    }
  }
  key(i, j) { return (i + 512) * 1024 + j + 512; }
  cell(x, z) { return clamp(Math.round((z + HALF) / CELL), 0, N - 1) * N + clamp(Math.round((x + HALF) / CELL), 0, N - 1); }
  near(x, z) { return this.grid.get(this.key(Math.floor(x / 16), Math.floor(z / 16))); }
  // Catmull-Rom: gölgelendiricideki ile birebir aynı
  macro(x, z) {
    const H = this.H, gx = (x + HALF) / CELL, gz = (z + HALF) / CELL, i = Math.floor(gx), j = Math.floor(gz), f = gx - i, g = gz - j;
    const f2 = f * f, f3 = f2 * f, g2 = g * g, g3 = g2 * g;
    const a0 = .5 * (-f3 + 2 * f2 - f), a1 = .5 * (3 * f3 - 5 * f2 + 2), a2 = .5 * (-3 * f3 + 4 * f2 + f), a3 = .5 * (f3 - f2);
    const b0 = .5 * (-g3 + 2 * g2 - g), b1 = .5 * (3 * g3 - 5 * g2 + 2), b2 = .5 * (-3 * g3 + 4 * g2 + g), b3 = .5 * (g3 - g2);
    if (i < 1 || j < 1 || i > N - 3 || j > N - 3) return H[clamp(j, 0, N - 1) * N + clamp(i, 0, N - 1)];
    const r = k => { const c = k * N + i; return a0 * H[c - 1] + a1 * H[c] + a2 * H[c + 1] + a3 * H[c + 2]; };
    return b0 * r(j - 1) + b1 * r(j) + b2 * r(j + 1) + b3 * r(j + 2);
  }
  sampleSplat(x, z, o) {
    const gx = clamp((x + HALF) / CELL, 0, N - 1.001), gz = clamp((z + HALF) / CELL, 0, N - 1.001), i = gx | 0, j = gz | 0, f = gx - i, g = gz - j;
    const c = (j * N + i) * 4, S = this.splat, w0 = (1 - f) * (1 - g), w1 = f * (1 - g), w2 = (1 - f) * g, w3 = f * g, d = N * 4;
    for (let k = 0; k < 4; k++) o[k] = (S[c + k] * w0 + S[c + 4 + k] * w1 + S[c + d + k] * w2 + S[c + d + 4 + k] * w3) / 255;
    return o;
  }
  detail(x, z) {
    const gx = x * DN / DSIZE, gz = z * DN / DSIZE, i = Math.floor(gx), j = Math.floor(gz), f = gx - i, g = gz - j, D = this.D, m = DN - 1;
    const a = D[(j & m) * DN + (i & m)], b = D[(j & m) * DN + (i + 1 & m)], c = D[(j + 1 & m) * DN + (i & m)], d = D[(j + 1 & m) * DN + (i + 1 & m)];
    return (a * (1 - f) + b * f) * (1 - g) + (c * (1 - f) + d * f) * g;
  }
  ground(x, z) {
    const s = this.sampleSplat(x, z, _s), amp = lerp(lerp(.16, .06, s[0]), .30, s[2]) * (1 - .5 * s[3]);
    return this.macro(x, z) + this.detail(x, z) * amp;
  }
  // Tekerlek ve gövde için: arazi + buz + kayalar
  height(x, z) {
    let h = this.ground(x, z) - this.rutAt(x, z);
    if (this.frozen && h < this.water) h = this.water;
    const g = this.near(x, z);
    if (g) for (const r of g.r) {
      const dx = x - r.x, dz = z - r.z, lx = (dx * r.c - dz * r.s) / r.rx, lz = (dx * r.s + dz * r.c) / r.rz, q = lx * lx + lz * lz;
      if (q < 1) { const t = r.y + r.ry * Math.sqrt(1 - q); if (t > h) h = t; }
    }
    return h;
  }
  surface(x, z, o) {
    const S = this.season.surf;
    if (this.frozen && this.ground(x, z) < this.water - .01) { Object.assign(o, this.season.ice); o.type = 'ice'; o.water = 0; return o; }
    const s = this.sampleSplat(x, z, _s);
    let wm = s[1], wr = s[2] * (1 - wm), wa = s[3] * (1 - wm) * (1 - wr), rest = Math.max(0, 1 - wm - wr - wa), wt = rest * s[0], wg = rest - wt;
    const g = this.near(x, z);
    if (g) for (const r of g.r) { const d = Math.hypot(x - r.x, z - r.z); if (d < Math.min(r.rx, r.rz) * .85) { wm = wa = wt = wg = 0; wr = 1; } }
    for (const k of ['mu', 'kp', 'C', 'crr', 'sink']) o[k] = S.mud[k] * wm + S.rock[k] * wr + S.sand[k] * wa + S.trail[k] * wt + S.grass[k] * wg;
    const m = Math.max(wm, wr, wa, wt, wg);
    o.type = m === wm ? 'mud' : m === wr ? 'rock' : m === wa ? 'sand' : m === wt ? 'trail' : 'grass';
    // hava: yağmur toprağı kayganlaştırıp çamuru derinleştirir, taze kar gömülmeyi artırır
    const k = this.wetK; if (k) { const e = wr > .5 ? .16 : .24; o.mu *= 1 - e * k; o.sink *= 1 + .7 * k; o.crr *= 1 + .35 * k * (1 - wr); if (o.type === 'trail') o.sink += .012 * k; } if (this.fresh) { o.sink += .025 * this.fresh * (1 - wr); o.crr *= 1 + .3 * this.fresh; }
    return o;
  }
  drop(t) { const i = this.trees.indexOf(t); if (i >= 0) this.trees.splice(i, 1); for (const g of this.grid.values()) { const k = g.t.indexOf(t); if (k >= 0) g.t.splice(k, 1); } }
  addSolid(o) { const R = o.trunk + 3; for (let i = Math.floor((o.x - R) / 16); i <= Math.floor((o.x + R) / 16); i++) for (let j = Math.floor((o.z - R) / 16); j <= Math.floor((o.z + R) / 16); j++) { const k = this.key(i, j); let a = this.grid.get(k); if (!a) this.grid.set(k, a = { t: [], r: [] }); a.t.push(o); } }
  // Çöken zemin: 20 cm hücrelerde iz derinliği (m). Tekerlek ve gövde bu çukurlara gerçekten oturur
  cut(x, z, d) { const R = this.rut, gx = (x + 1600) * 5, gz = (z + 1600) * 5, i = Math.round(gx), j = Math.round(gz); if (R.size > 9e5) R.clear(); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const e = Math.hypot(i + a - gx, j + b - gz), v = d * (e < .85 ? 1 : e < 1.4 ? .45 : 0); if (v < .01) continue; const k = (i + a) * 16384 + j + b, o = R.get(k) || 0; if (v > o) R.set(k, v); } }
  rutAt(x, z) { const R = this.rut; if (!R.size) return 0; const gx = (x + 1600) * 5, gz = (z + 1600) * 5, i = Math.floor(gx), j = Math.floor(gz), f = gx - i, g = gz - j, k = i * 16384 + j, a = R.get(k) || 0, b = R.get(k + 16384) || 0, c = R.get(k + 1) || 0, d = R.get(k + 16385) || 0; return a + b + c + d === 0 ? 0 : (a * (1 - f) + b * f) * (1 - g) + (c * (1 - f) + d * f) * g; }
  // Tekerlek izi belleği: aynı izden geçtikçe kar sıkışır, çamur derinleşir
  packAt(x, z, ds) { const k = Math.floor((x + 1600) * 2.5) * 8192 + Math.floor((z + 1600) * 2.5), p = this.pack.get(k) || 0; if (ds > 0) { if (this.pack.size > 8e4) this.pack.clear(); this.pack.set(k, Math.min(1, p + ds * .9)); } return p; }
  // Dere akıntısı (m/s), yatağın ortasında en hızlı
  flow(x, z) {
    if (this.frozen) return [0, 0]; const R = this.river; let b = 400, i = -1; for (let q = 0; q < R.length - 2; q++) { const d = (R[q][0] - x) ** 2 + (R[q][1] - z) ** 2; if (d < b) { b = d; i = q; } } if (i < 0) return [0, 0];
    const dx = R[i + 2 < R.length ? i + 2 : i][0] - R[i][0], dz = R[i + 2 < R.length ? i + 2 : i][1] - R[i][1], l = Math.hypot(dx, dz) || 1, v = (1.1 + this.water * 3.2) * (1 + .5 * (this.wetK || 0)) * smooth(20, 4, Math.sqrt(b)); return [dx / l * v, dz / l * v];
  }
  setSeason(s) { this.pack.clear(); this.rut.clear(); this.wetK = 0; this.fresh = 0; this.season = s; this.water = s.water; this.frozen = !!s.ice; }
  nearestTrail(x, z) {
    let b = 1e9, r = null;
    this.trails.forEach((pts, t) => pts.forEach((p, i) => { const d = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (d < b) { b = d; r = { t, i }; } }));
    const pts = this.trails[r.t], q = pts[(r.i + 2) % pts.length], p = pts[r.i];
    return { x: p[0], z: p[1], yaw: Math.atan2(q[0] - p[0], q[1] - p[1]), d: Math.sqrt(b), ...r };
  }
}
const _s = [0, 0, 0, 0];
