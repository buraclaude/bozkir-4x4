// Ortak matematik: rastgele sayı, gürültü, yumuşatma
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const P = new Uint8Array(512), GX = new Float32Array(256), GY = new Float32Array(256);
{
  const r = rng(20417), p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
  for (let i = 0; i < 256; i++) { const a = r() * Math.PI * 2; GX[i] = Math.cos(a); GY[i] = Math.sin(a); }
}
// Perlin gürültüsü, yaklaşık [-1, 1]. per verilirse döşenebilir.
export function noise(x, y, per = 256) {
  const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y;
  const m = v => ((v % per) + per) % per & 255;
  let x0, x1, y0, y1;
  if (per === 256) { x0 = X & 255; x1 = (X + 1) & 255; y0 = Y & 255; y1 = (Y + 1) & 255; }
  else { x0 = m(X); x1 = m(X + 1); y0 = m(Y); y1 = m(Y + 1); }
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = P[P[x0] + y0], b = P[P[x1] + y0], c = P[P[x0] + y1], d = P[P[x1] + y1];
  const n0 = GX[a] * fx + GY[a] * fy, n1 = GX[b] * (fx - 1) + GY[b] * fy;
  const n2 = GX[c] * fx + GY[c] * (fy - 1), n3 = GX[d] * (fx - 1) + GY[d] * (fy - 1);
  return (n0 + (n1 - n0) * u + (n2 - n0 + (n0 - n1 - n2 + n3) * u) * v) * 1.5;
}
export function fbm(x, y, oct) {
  let s = 0, a = .5;
  for (let i = 0; i < oct; i++) { s += a * noise(x, y); x = x * 2.03 + 17.3; y = y * 2.03 - 9.1; a *= .5; }
  return s;
}
export function ridged(x, y, oct) {
  let s = 0, a = .5;
  for (let i = 0; i < oct; i++) { const n = 1 - Math.abs(noise(x, y)); s += a * n * n; x = x * 2.1 + 5.7; y = y * 2.1 + 3.3; a *= .5; }
  return s;
}
export const pause = () => new Promise(r => setTimeout(r, 0));
