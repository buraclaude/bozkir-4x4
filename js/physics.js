// Araç fiziği: 6 serbestlik dereceli gövde, bağımsız dört tekerlek, bristle (kıl) tipi lastik modeli,
// tork konvertörlü 8 ileri otomatik şanzıman, arazi vitesi, diferansiyel kilitleri, ABS / çekiş / savrulma kontrolü.
// Eksenler: yerel +z ileri, +y yukarı, +x sol. Birimler SI.
import { clamp, lerp } from './util.js';
import { VEHICLES, TIRES } from './vehicles.js';
const G = 9.81;
const GEARS = [4.71, 3.14, 2.10, 1.67, 1.285, 1.0, .839, .667], REV = 3.30, FINAL = 3.55, LOW = 2.93;
const TQ = [[0, 0], [600, 210], [1000, 310], [1600, 500], [4500, 500], [5200, 440], [5800, 360], [6200, 0]];
function engineTorque(rpm) { for (let i = 1; i < TQ.length; i++) if (rpm < TQ[i][0]) { const a = TQ[i - 1], b = TQ[i]; return lerp(a[1], b[1], (rpm - a[0]) / (b[0] - a[0])); } return 0; }
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// Gövdenin yere değebilen noktaları ve yüzdürme noktaları araç boyuna göre kaydırılır
function shape(v) {
  const C = v.C, o = C.bodyZ + .05, fz = z => z + o + (z < -1 ? v.dr : 0), H = [], F = [], pk = v.id === 'pikap';
  for (const x of [-.88, .88]) { H.push([x, -.22, 2.28], [x, .42, 2.2], [x, -.2, -2.25], [x, .42, -2.25], [x, -.3, .55], [x, -.3, -.55], [x * .82, 1.1, .35], [x * .82, 1.1, pk ? -.99 : -2], [x * .82, 1.1, -.8], [x, .42, 1.1], [x, .42, -.6]); }
  H.push([0, -.22, 2.35], [0, -.42, 1.4], [0, -.42, -1.5], [0, -.38, 0], [0, -.22, -2.35]); for (const x of [-.6, .6]) for (const z of [-1.8, -.6, .6, 1.8]) F.push([x, -.35, fz(z)]);
  return [H.map(p => [p[0], p[1], fz(p[2])]), F];
}

export class Vehicle {
  constructor(world, spec = VEHICLES[0], up = {}) {
    this.spec = spec; this.C = spec.C; [this.hull, this.flo] = shape(spec); this.cargo = 0; this.bog = 0; this.setUp(up, true);
    this.world = world; this.p = [0, 0, 0]; this.q = [0, 0, 0, 1]; this.v = [0, 0, 0]; this.w = [0, 0, 0];
    this.wheels = [[1, 1], [-1, 1], [1, 0], [-1, 0]].map(([s, f]) => ({
      m: [s * this.C.track, this.C.mountY, f ? this.C.zf : this.C.zr], front: !!f, side: s, w: 0, ang: 0, comp: .17, ext: .17, ux: 0, uy: 0, dig: 0, T: 25,
      load: 0, contact: false, kappa: 0, alpha: 0, steer: 0, slip: 0, sink: 0, surf: { type: 'grass' }, c: [0, 0, 0], n: [0, 1, 0], fx: 0, fy: 0, wet: 0, abs: 0
    }));
    this.rpm = 800; this.gear = 1; this.mode = 'D'; this.manual = false; this.low = false; this.lockC = false; this.lockR = false; this.tc = true;
    this.pressure = 2.2; this.steer = 0; this.throttle = 0; this.brake = 0; this.hand = 0; this.shiftT = 0; this.sinceShift = 9; this.running = true; this.load = 0;
    this.setUp(up); this.fuel = this.cap; this.engT = 72; this.used = 0; this.hdc = false; this.hdcOn = false; this.winch = null; this.flow = [0, 0]; this.flowT = 0; this.repair();
    this.impact = 0; this.scrape = 0; this.depth = 0; this.g = [0, 0, 0]; this.speed = 0; this.stall = 0; this.converterOut = 0;
  }
  setUp(up, first) { this.up = up; this.tire = TIRES[up.tire || 0] || TIRES[0]; this.cap = this.C.tank + (up.tank ? 40 : 0); if (!first) for (const w of this.wheels) w.m[1] = this.C.mountY - (up.lift ? .06 : 0); }
  // ---- hasar: gövdede ezik, ön düzende kaçıklık, radyatörde sızıntı
  repair() { this.dents = []; this.dentV = (this.dentV || 0) + 1; this.dmg = { f: 0, r: 0, l: 0, s: 0 }; this.align = 0; this.lamp = [1, 1]; this.fuel = this.cap; this.hitT = 0; this.engT = Math.min(this.engT || 72, 90); for (const w of this.wheels) w.T = 25; }
  get damage() { const d = this.dmg; return Math.min(1, (d.f + d.r + d.l + d.s) / 2.2); }
  dent(r, n, vn) {
    if (this.up.guard) vn = 2.2 + (vn - 2.2) * .5; if (vn < 2.6 || this.hitT > 0) return; this.hitT = .12; const B = this.B, l = [dot(r, B[0]), dot(r, B[1]), dot(r, B[2])], m = [dot(n, B[0]), dot(n, B[1]), dot(n, B[2])], a = clamp((vn - 2.2) * .022, .01, .17);
    const o = this.dents.find(d => Math.hypot(d.p[0] - l[0], d.p[1] - l[1], d.p[2] - l[2]) < .45); if (o) o.a = Math.min(.21, o.a + a * .6); else { if (this.dents.length >= 8) this.dents.shift(); this.dents.push({ p: l, n: m, a }); } this.dentV++;
    const k = Math.abs(m[2]) > .6 ? (m[2] < 0 ? 'f' : 'r') : m[0] < 0 ? 'l' : 's'; this.dmg[k] = Math.min(1, this.dmg[k] + a * 3.3); if (k !== 'r' && vn > 5 && l[2] > .4) this.align = clamp(this.align + (l[0] > 0 ? -1 : 1) * a * .12, -.035, .035); if (k === 'f' && Math.abs(l[0]) > .3 && a > .05) this.lamp[l[0] > 0 ? 0 : 1] = 0;
  }
  // ---- vinç: ön tampondan ağaca ya da yer kazığına çelik halat
  attach() {
    if (this.winch) { this.winch = null; return null; } const W = this.world, Z = this.B[2], h = this.toWorld([0, -.11, this.C.front + .09]), x = this.p[0] + h[0], z = this.p[2] + h[2]; let best = 1e9, r = null;
    const N = this.npc; if (N) { const dx = N.p[0] - x, dz = N.p[2] - z, d = Math.hypot(dx, dz), c = (dx * Z[0] + dz * Z[2]) / (d * Math.hypot(Z[0], Z[2])); if (d < 30 && d > 2.5 && c > .55) { const e = (N.B[2][0] * dx + N.B[2][2] * dz) < 0 ? N.C.front + .05 : N.C.rear - .05, o = { veh: N, l: [0, -.11, e], f: 0 }; this.pin(o); o.len = Math.hypot(o.x - x, o.y - this.p[1] - h[1], o.z - z) + .05; return this.winch = o; } }
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const g = W.near(x + i * 16, z + j * 16); if (!g) continue; for (const t of g.t) { const dx = t.x - x, dz = t.z - z, d = Math.hypot(dx, dz), c = (dx * Z[0] + dz * Z[2]) / (d * Math.hypot(Z[0], Z[2])); if (d < 4 || d > 28 || c < .75) continue; const s = d * (1.6 - c); if (s < best) { best = s; r = t; } } }
    const k = 1 / Math.hypot(Z[0], Z[2]), o = r ? { x: r.x, z: r.z, y: r.y + .95, tree: true } : { x: x + Z[0] * k * 20, z: z + Z[2] * k * 20 }; if (!r) o.y = W.height(o.x, o.z) + .18; o.len = Math.hypot(o.x - x, o.y - this.p[1] - h[1], o.z - z) + .05; o.f = 0; return this.winch = o;
  }
  pin(o) { const r = o.veh.toWorld(o.l), p = o.veh.p; o.x = p[0] + r[0]; o.y = p[1] + r[1]; o.z = p[2] + r[2]; }
  basis() {
    const [x, y, z, w] = this.q;
    return this.B = [[1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)], [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)], [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)]];
  }
  toWorld(l) { const [X, Y, Z] = this.B; return [X[0] * l[0] + Y[0] * l[1] + Z[0] * l[2], X[1] * l[0] + Y[1] * l[1] + Z[1] * l[2], X[2] * l[0] + Y[2] * l[1] + Z[2] * l[2]]; }
  reset(x, z, yaw) {
    const W = this.world; let h = -1e9;
    for (const a of [-1, 0, 1]) for (const b of [-1.5, 0, 1.5]) h = Math.max(h, W.height(x + a * Math.cos(yaw) + b * Math.sin(yaw), z - a * Math.sin(yaw) + b * Math.cos(yaw)));
    // araziye uygun eğimle yerleştir
    const s = Math.sin(yaw), c = Math.cos(yaw), hf = W.height(x + s * 1.45, z + c * 1.45), hr = W.height(x - s * 1.45, z - c * 1.45), p = -Math.atan2(hf - hr, 2.9) / 2, y = yaw / 2;
    this.q = [Math.cos(y) * Math.sin(p), Math.sin(y) * Math.cos(p), -Math.sin(y) * Math.sin(p), Math.cos(y) * Math.cos(p)];
    this.p = [x, Math.max((hf + hr) / 2, h - .15) + this.C.cg + .1, z]; this.v = [0, 0, 0]; this.w = [0, 0, 0];
    for (const w of this.wheels) { w.w = 0; w.ux = w.uy = 0; w.dig = 0; w.q = []; w.sink = 0; }
    this.gear = 1; this.mode = 'D'; this.rpm = 800; this.running = true; this.stall = 0; this.basis();
  }
  push(F, r) { this.F[0] += F[0]; this.F[1] += F[1]; this.F[2] += F[2]; const t = cross(r, F); this.T[0] += t[0]; this.T[1] += t[1]; this.T[2] += t[2]; }
  velAt(r) { const c = cross(this.w, r); return [this.v[0] + c[0], this.v[1] + c[1], this.v[2] + c[2]]; }

  // inp: { throttle 0..1, brake 0..1, steer -1..1 (sol +), hand 0..1 }
  step(dt, inp) {
    const W = this.world, B = this.basis(), [X, Y, Z] = B, m = this.C.mass + this.cargo;
    this.F = [0, -m * G, 0]; this.T = [0, 0, 0];
    const vf = dot(this.v, Z), speed = Math.hypot(...this.v); this.speed = vf;
    // ---- sürücü girişleri ve ileri/geri seçimi
    let thr = inp.throttle, brk = inp.brake;
    // gaz her zaman ileri, fren her zaman geri: ters yönde hareket varken önce frenler, yavaşlayınca vites değişir.
    // Kaygan yokuşta fren aracı durduramazsa bir saniye sonra yine de istenen yöne geçer.
    this.turnT = this.mode === 'R' && thr > .1 ? (this.turnT || 0) + dt : 0;
    if (this.mode === 'D' && brk > .1 && vf < .6 && thr < .05) { this.mode = 'R'; this.gear = -1; this.shiftT = .3; }
    else if (this.mode === 'R' && thr > .1 && (vf > -.6 || this.turnT > 1 && vf > -4)) { this.mode = 'D'; this.gear = 1; this.shiftT = .3; }
    if (this.mode === 'R') [thr, brk] = [brk * clamp((10 + vf) / 1.5, 0, 1), thr]; // geri viteste hız yaklaşık 35 km/sa ile sınırlı
    this.throttle += (thr - this.throttle) * Math.min(1, dt * 9); this.brake += (brk - this.brake) * Math.min(1, dt * 14); this.hand = inp.hand;
    const maxSteer = .62 / (1 + (speed / 17) ** 2 * 1.25);
    const tgt = inp.steer * maxSteer, rate = (Math.abs(tgt) < Math.abs(this.steer) ? 2.4 : 1.35) * dt;
    this.steer += clamp(tgt - this.steer, -rate, rate);
    const L = this.C.zf - this.C.zr, curv = Math.tan(this.steer + this.align) / L; if (this.hitT > 0) this.hitT -= dt;
    // yokuş iniş kontrolü: gaz ve fren bırakılınca aracı frenle yürüme hızında tutar
    const dn = this.gear < 0 ? Z[1] : -Z[1]; this.hdcOn = this.hdc && thr < .05 && brk < .05 && dn > .07 && Math.abs(vf) < 14; if (this.hdcOn) this.brake = Math.max(this.brake, clamp((Math.abs(vf) - 1.9) * .35, 0, .75));
    // ---- lastik basıncı etkisi: düşük basınç yumuşak zeminde tutunmayı artırır
    const soft = clamp((2.2 - this.pressure) / 1.2, 0, 1), R = this.C.R - .018 * soft;
    const ws = this.wheels; let nContact = 0;
    // ---- süspansiyon
    for (const w of ws) {
      w.steer = w.front ? Math.atan(L * curv / (1 - curv * w.m[0])) : 0;
      const cs = Math.cos(w.steer), sn = Math.sin(w.steer);
      const h = [Z[0] * cs + X[0] * sn, Z[1] * cs + X[1] * sn, Z[2] * cs + X[2] * sn], r = this.toWorld(w.m), mx = this.p[0] + r[0], my = this.p[1] + r[1], mz = this.p[2] + r[2];
      let best = 1e9, bo = 0;
      if (Y[1] > .25) for (let k = -3; k <= 3; k++) {
        const a = k * .33, o = Math.sin(a) * R, bx = mx + h[0] * o, by = my + h[1] * o, bz = mz + h[2] * o;
        let t = (by - W.height(bx, bz)) / Y[1]; t += (by - Y[1] * t - W.height(bx - Y[0] * t, bz - Y[2] * t)) / Y[1];
        const ext = t - Math.cos(a) * R; if (ext < best) { best = ext; bo = o; }
      }
      best += w.sink; w.hub = r; w.h = h;
      w.contact = best < this.C.travel; w.pcomp = w.comp; w.comp = this.C.travel - Math.max(best, -.12);
      if (!w.contact) { w.comp = 0; w.ext = Math.min(this.C.travel, w.ext + dt * 3.2); w.load = 0; w.sink *= 1 - dt * 4; w.rate = 0; continue; }
      nContact++; w.ext = Math.max(0, best);
      const reach = Math.sqrt(R * R - bo * bo) - w.sink;
      const rc = [r[0] + h[0] * bo - Y[0] * (best + reach), r[1] + h[1] * bo - Y[1] * (best + reach), r[2] + h[2] * bo - Y[2] * (best + reach)];
      const cx = this.p[0] + rc[0], cz = this.p[2] + rc[2], e = .16;
      let n = norm([W.height(cx - e, cz) - W.height(cx + e, cz), 2 * e, W.height(cx, cz - e) - W.height(cx, cz + e)]);
      // tekerleğin dokunduğu kenar, basamak çıkarken normali geriye yatırır
      if (Math.abs(bo) > .14) n = norm([n[0] * .5 + (Y[0] * reach - h[0] * bo) / R * .5, n[1] * .5 + (Y[1] * reach - h[1] * bo) / R * .5, n[2] * .5 + (Y[2] * reach - h[2] * bo) / R * .5]);
      w.n = n; w.rc = rc; w.c = [cx, this.p[1] + rc[1], cz]; w.vc = this.velAt(rc);
      w.rate = -dot(w.vc, n) / Math.max(.4, dot(Y, n)); W.surface(cx, cz, w.surf);
    }
    for (let i = 0; i < 4; i++) {
      const w = ws[i]; if (!w.contact) continue;
      const o = ws[i ^ 1], ks = w.front ? this.C.kf : this.C.kr, k = (w.front ? 33500 : 31500) * ks, over = w.comp - (this.C.travel - .055);
      let f = k * w.comp + ((w.rate > 0 ? 3000 : 4700) * w.rate + (w.front ? 15000 : 8000) * (w.comp - o.comp)) * ks;
      if (over > 0) f += 260000 * over + 9000 * Math.max(0, w.rate);
      w.load = clamp(f, 0, 70000) * clamp(dot(Y, w.n) * 1.2, 0, 1);
    }
    // ---- güç aktarımı
    const ratio = this.gear > 0 ? GEARS[this.gear - 1] * FINAL * (this.low ? LOW : 1) : this.gear < 0 ? -REV * FINAL * (this.low ? LOW : 1) : 0;
    const wAvg = (ws[0].w + ws[1].w + ws[2].w + ws[3].w) / 4, wt = wAvg * ratio, we = this.rpm * Math.PI / 30;
    this.sinceShift += dt; if (this.shiftT > 0) this.shiftT -= dt;
    let cut = this.shiftT > 0 ? .15 : 1, escBrake = [0, 0, 0, 0];
    if (this.tc) {
      let mx = 0; for (const w of ws) if (w.contact && w.kappa > mx) mx = w.kappa;
      cut *= 1 - clamp((mx - .42) * 1.3, 0, .55);
      if (speed > 7 && nContact >= 3) {           // savrulma kontrolü
        const want = vf * curv / (1 + (vf / 27) ** 2), lim = 5.5 / Math.max(6, Math.abs(vf)), err = dot(this.w, Y) - clamp(want, -lim, lim);
        const b = clamp((Math.abs(err) - .16) * 2600, 0, 1300); if (b > 0) { escBrake[err > 0 ? 1 : 0] = b; cut *= .6; }
      }
    }
    const idle = this.running ? clamp((82 - we) * 9, 0, 190) : 0;
    let Te = this.running ? engineTorque(this.rpm) * this.C.tq * (this.up.eng ? 1.18 : 1) * this.throttle * cut + idle * (1 - this.throttle) : 0;
    if (this.rpm > 5900) Te = 0; if (this.engT > 116) Te *= lerp(1, .45, clamp((this.engT - 116) / 10, 0, 1));
    // yakıt ve soğutma suyu: ısı motor gücünden gelir, radyatör hız ve sağlamlığa göre atar
    { const P = Math.max(0, Te) * we, amb = W.season.temp, leak = clamp((this.dmg.f - .4) * 1.5, 0, .92); if (this.running) { const u = (P / .31 + 11000) / 34.2e6 * dt; this.fuel = Math.max(0, this.fuel - u); this.used += u; if (!this.fuel) this.running = false; }
      const open = clamp((this.engT - 82) / 10, .02, 1); this.engT += dt * ((this.running ? 3500 + P * .55 : 0) - (this.engT - amb) * (1500 + 130 * speed) * open * (1 - leak) - (this.engT - amb) * 14) / 95000; if (this.engT > 131) this.running = false; }
    const fric = 16 + this.rpm * .0125 * (1 - this.throttle * .6); this.load = Te / 500;
    let Tp = 0, Tt = 0;
    if (ratio && this.shiftT <= .12) {
      const sr = clamp(wt / Math.max(we, 20), -1, 1.6), cap = .0062 * we * we;
      Tp = cap * clamp(1 - Math.pow(Math.max(sr, 0), 5), -.6, 1); Tt = Tp * (sr < .86 && Tp > 0 ? lerp(2.05, 1, Math.max(sr, 0) / .86) : 1);
      const lock = clamp((Math.max(wt, 0) - (this.low ? 85 : 135)) / 60, 0, 1) * (this.gear > 1 || this.low || this.throttle < .1 ? 1 : .25);
      if (lock > 0) { const Iw = 4 * 2.6, c = 14 * lock, ce = c / (1 + c * dt * (1 / .22 + ratio * ratio / Iw)), t = ce * (we - wt); Tp = Tp * (1 - lock) + t; Tt = Tt * (1 - lock) + t; }
    }
    const wn = we + (Te - fric * Math.min(1, we / 10) - Tp) / .22 * dt; this.rpm = clamp(wn, 0, 640) * 30 / Math.PI;
    if (this.running && this.rpm < 320) this.rpm = 320;
    const Tw = Tt * ratio * .93 / 4;
    // ---- tekerlek: fren, çekiş ve lastik kuvvetleri
    const Iw = 2.2 + .035 * ratio * ratio / 4;
    for (let i = 0; i < 4; i++) {
      const w = ws[i]; let tq = Tw, slipx = 0;
      let bt = this.brake * (w.front ? 3500 : 2100) + escBrake[i] + (w.front ? 0 : this.hand * 3600);
      if (w.contact) {
        const n = w.n, hn = dot(w.h, n), f = norm([w.h[0] - n[0] * hn, w.h[1] - n[1] * hn, w.h[2] - n[2] * hn]), s = cross(n, f), vc = w.vc, vx = dot(vc, f), vy = dot(vc, s), sf = w.surf;
        const pk = W.packAt ? W.packAt(w.c[0], w.c[2], Math.abs(vx) * dt) : 0;
        if (pk) { if (W.season.snow && sf.type !== 'ice') { sf.sink *= 1 - .6 * pk; sf.crr *= 1 - .45 * pk; sf.mu *= 1 + .16 * pk; } else if (sf.type === 'mud') { sf.sink *= 1 + .45 * pk; sf.crr *= 1 + .25 * pk; } }
        const tk = W.season.snow && sf.type !== 'ice' ? 'snow' : sf.type; sf.mu *= this.tire.mu[tk] || 1; sf.sink *= this.tire.sink; if (this.tire.id === 'kum' && tk === 'sand') sf.crr *= .75; if (this.bog) { sf.crr += this.bog; sf.sink += .1; }
        const loose = sf.type === 'snow' || sf.type === 'mud' || sf.type === 'sand' || (W.season.snow && sf.type !== 'ice');
        const mu = sf.mu * (1 + soft * (loose ? .26 : sf.type === 'rock' ? .12 : .03)) * (1 - .07 * (w.load / 5500 - 1)), sig = .24;
        slipx = w.w * R - vx; const V = Math.max(Math.abs(vx), Math.abs(w.w * R), Math.abs(vy));
        w.ux = (w.ux + dt * slipx) / (1 + dt * V / sig); w.uy = (w.uy - dt * vy) / (1 + dt * V / sig);
        w.kappa = w.ux / sig * Math.sign(vx || 1); w.alpha = w.uy / sig;
        let qx = w.ux / sig / sf.kp, qy = w.uy / sig / (sf.kp * 1.05), q = Math.hypot(qx, qy); const qm = 1.02 / sf.kp;
        if (q > qm) { const k = qm / q; w.ux *= k; w.uy *= k; qx *= k; qy *= k; q = qm; }
        const Fm = Math.max(0, mu) * w.load, mag = q > 1e-6 ? Math.sin(sf.C * Math.atan(Math.tan(Math.PI / 2 / sf.C) * q)) * Fm / q : 0;
        let Fx = mag * qx, Fy = mag * qy; const lowv = clamp(1 - V / 3, 0, 1) * Math.min(1, w.load / 3000);
        Fx += 480 * slipx * lowv; Fy += -1400 * vy * lowv; const ft = Math.hypot(Fx, Fy); if (ft > Fm) { Fx *= Fm / ft; Fy *= Fm / ft; }
        w.fx = Fx; w.fy = Fy; w.slip = Math.hypot(slipx, vy); w.muN = ft / (Fm || 1);
        // gömülme: patinaj kazar, ilerleme düzeltir
        const dz = sf.sink * (1 - .55 * soft); w.dig = clamp(w.dig + dt * (Math.abs(slipx) > 1.2 ? sf.sink * .5 * Math.min(Math.abs(slipx), 8) * .35 : 0) - dt * w.dig * Math.min(1.6, Math.abs(vx) * .5), 0, sf.sink * 1.6);
        const ru = W.rutAt ? W.rutAt(w.c[0], w.c[2]) : 0; w.sink += (Math.min(.26 - ru * .5, Math.max(0, dz * Math.min(1.5, w.load / 5500) - ru) + w.dig) - w.sink) * Math.min(1, dt * 10); w.tot = w.sink + ru;
        // iz, tekerlek geçtikten sonra zemine kazınır; böylece tekerlek kendi izine düşmez
        if (W.cut) { const q = w.q ||= [], l = q[q.length - 1]; if (!l || Math.hypot(l[0] - w.c[0], l[1] - w.c[2]) > .1) q.push([w.c[0], w.c[2], w.tot]); while (q.length && Math.hypot(q[0][0] - w.c[0], q[0][1] - w.c[2]) > .46) { const a = q.shift(); if (a[2] > .012) W.cut(a[0], a[1], a[2]); } }
        const roll = (sf.crr * (1 - .45 * soft * (loose ? 1 : -.4)) + w.dig * .55) * w.load;
        tq += -Fx * R - roll * R * Math.tanh(w.w * 2);
        this.push([n[0] * w.load + f[0] * Fx + s[0] * Fy, n[1] * w.load + f[1] * Fx + s[1] * Fy, n[2] * w.load + f[2] * Fx + s[2] * Fy], w.rc);
        // ABS
        if (Math.abs(vx) > 2.2 && this.brake > .05) { const k = (w.w * R - vx) / Math.abs(vx) * Math.sign(vx); const lim = -(sf.kp + .1); w.abs = clamp(w.abs + (k < lim ? dt * 28 : -dt * 9), 0, .92); bt *= 1 - w.abs; } else w.abs = 0;
        if (this.tc && !this.lockR && Math.abs(slipx) > .9 && slipx * ratio > 0 && this.throttle > .08) bt += clamp((Math.abs(slipx) - .9) * 620, 0, 1500);
      } else { w.fx = w.fy = 0; w.slip = 0; w.kappa = 0; w.ux = w.uy = 0; tq -= w.w * 1.2; if (this.tc && Math.abs(w.w * R - vf) > 2 && this.throttle > .08) bt += 900; }
      w.w += tq / Iw * dt; // fren diski ısısı: 400 °C üstünde balata zayıflar
      bt *= 1 - clamp((w.T - 400) / 480, 0, .6); const wet = !W.frozen && w.contact && w.c[1] < W.water - .12; w.T += dt * (Math.min(bt, 1e4) * Math.abs(w.w) * .9 - (w.T - W.season.temp) * (9 + 1.6 * speed + (wet ? 420 : 0))) / 5200;
      const db = bt / Iw * dt; w.w = Math.abs(w.w) <= db ? 0 : w.w - Math.sign(w.w) * db;
    }
    // diferansiyel kilitleri (açısal momentum korunur)
    if (this.lockR) ws[2].w = ws[3].w = (ws[2].w + ws[3].w) / 2;
    if (this.lockC || this.low) { const d = (ws[2].w + ws[3].w - ws[0].w - ws[1].w) / 4; ws[0].w += d; ws[1].w += d; ws[2].w -= d; ws[3].w -= d; }
    else { const d = (ws[2].w + ws[3].w - ws[0].w - ws[1].w) / 4 * Math.min(1, dt * 14); ws[0].w += d; ws[1].w += d; ws[2].w -= d; ws[3].w -= d; }
    for (const w of ws) w.ang = (w.ang + w.w * dt) % (Math.PI * 2);
    this.autoShift(Math.abs(vf) / R * Math.abs(ratio) * 30 / Math.PI);
    // ---- hava direnci
    const wd = W.wind || [0, 0], av = [this.v[0] - wd[0], this.v[1], this.v[2] - wd[1]], as = Math.hypot(...av), dr = .5 * 1.22 * .42 * 2.75 * as, al = dot(av, X), ak = dr * 1.9 * al; for (let i = 0; i < 3; i++) this.F[i] -= dr * av[i] + ak * X[i];
    if (this.winch) {
      const o = this.winch, pw = this.up.winch ? 1.45 : 1; if (o.veh) this.pin(o); const r = this.toWorld([0, -.11, this.C.front + .09]), d = [o.x - this.p[0] - r[0], o.y - this.p[1] - r[1], o.z - this.p[2] - r[2]], l = Math.hypot(...d), n = d.map(v => v / (l || 1)), vr = dot(this.velAt(r), n) - (o.veh ? dot(o.veh.v, n) : 0);
      if (this.running && o.f < 46000 * pw) o.len = Math.max(o.veh ? 3 : 1.4, o.len - .42 * pw * dt); if (o.len < l - .6) o.len = l - .6; o.len = Math.min(o.len, l + .15); const f = clamp(95000 * (l - o.len) - 9000 * vr, 0, l > o.len ? 56000 * pw : 0); o.f += (f - o.f) * Math.min(1, dt * 30); this.push(n.map(v => v * f), r); if (o.veh) (o.veh.ext ||= []).push([n.map(v => -v * f), o.veh.toWorld(o.l)]); if (l < (o.veh ? .4 : 2.1) || Y[1] < 0 && l > 34) this.winch = null;
    }
    // ---- su: kaldırma ve sürükleme
    if (this.ext) { for (const e of this.ext) this.push(e[0], e[1]); this.ext = null; }
    this.depth = 0; if ((this.flowT -= dt) < 0) { this.flowT = .1; this.flow = W.flow ? W.flow(this.p[0], this.p[2]) : [0, 0]; } const fl = this.flow;
    if (!W.frozen) for (const l of this.flo) {
      const r = this.toWorld(l), d = W.water - (this.p[1] + r[1]);
      if (d > 0 && W.macro(this.p[0] + r[0], this.p[2] + r[2]) < W.water) {
        const v = this.velAt(r); v[0] -= fl[0]; v[2] -= fl[1]; const s = Math.hypot(...v), k = Math.min(d, 1.1); this.depth = Math.max(this.depth, d + .37);
        const c = (170 * s + 260) * k; this.push([-v[0] * c, 9810 * .93 * k * .30 - v[1] * c * 1.5, -v[2] * c], r);
      }
    }
    if (this.depth > 1.28) { this.stall += dt; if (this.stall > 1.5) this.running = false; } else this.stall = Math.max(0, this.stall - dt);
    this.bodyContacts(dt);
    // ---- tümleme
    const I = this.C.I;
    const im = dt / m, g0 = this.v.slice();
    for (let i = 0; i < 3; i++) this.v[i] += this.F[i] * im;
    const tl = [dot(this.T, X), dot(this.T, Y), dot(this.T, Z)], wl = [dot(this.w, X), dot(this.w, Y), dot(this.w, Z)];
    wl[0] += dt * (tl[0] - (I[2] - I[1]) * wl[1] * wl[2]) / I[0]; wl[1] += dt * (tl[1] - (I[0] - I[2]) * wl[2] * wl[0]) / I[1]; wl[2] += dt * (tl[2] - (I[1] - I[0]) * wl[0] * wl[1]) / I[2];
    const wl2 = Math.hypot(...wl); if (wl2 > 9) for (let i = 0; i < 3; i++) wl[i] *= 9 / wl2;
    this.w = this.toWorld(wl);
    for (let i = 0; i < 3; i++) this.p[i] += this.v[i] * dt;
    const a = [(this.v[0] - g0[0]) / dt, (this.v[1] - g0[1]) / dt, (this.v[2] - g0[2]) / dt], k = Math.min(1, dt * 8);
    this.g[0] += (dot(a, X) / G - this.g[0]) * k; this.g[1] += (dot(a, Y) / G - this.g[1]) * k; this.g[2] += (dot(a, Z) / G - this.g[2]) * k;
    const [x, y, z, w] = this.q, [p, q, r] = this.w, h = dt / 2, n = [x + h * (p * w + q * z - r * y), y + h * (q * w + r * x - p * z), z + h * (r * w + p * y - q * x), w + h * (-p * x - q * y - r * z)], il = 1 / Math.hypot(...n);
    this.q = n.map(v => v * il);
    const rr = Math.hypot(this.p[0], this.p[2]); if (rr > 1380) { const k = 1380 / rr; this.p[0] *= k; this.p[2] *= k; }
  }
  autoShift(rpmT) {
    if (this.manual || this.gear < 1 || this.shiftT > 0) return;
    const t = this.throttle, up = lerp(2050, 5400, Math.pow(t, 1.15)), dn = lerp(1080, 2700, t);
    if (rpmT > up && this.gear < 8 && this.sinceShift > .55) this.shift(1);
    else if (this.gear > 1 && rpmT < dn && this.sinceShift > .5) { const r2 = rpmT * GEARS[this.gear - 2] / GEARS[this.gear - 1]; if (r2 < up * .93) this.shift(-1); }
  }
  shift(d) {
    let g = this.gear + d; if (g === 0 && this.manual) g = Math.abs(this.speed) < 1.5 ? (d < 0 ? -1 : 1) : this.gear;
    g = clamp(g, -1, 8); if (!g || g === this.gear) return; this.gear = g; this.mode = g < 0 ? 'R' : 'D'; this.shiftT = .24; this.sinceShift = 0;
  }
  hit(n, r, pen, v, k, c, mu, dt, dent = 0) {
    const vn = dot(v, n), f = Math.max(0, k * pen - c * vn), vt = [v[0] - n[0] * vn, v[1] - n[1] * vn, v[2] - n[2] * vn], s = Math.hypot(...vt), ff = Math.min(mu * f, s * 2500) / (s || 1);
    this.push([n[0] * f - vt[0] * ff, n[1] * f - vt[1] * ff, n[2] * f - vt[2] * ff], r);
    if (dent) this.dent(r, n, -vn * dent);
    if (-vn > .8) this.impact = Math.max(this.impact, -vn); this.scrape = Math.max(this.scrape, s * Math.min(1, f / 6000)); void dt;
  }
  bodyContacts(dt) {
    const W = this.world, [X, Y, Z] = this.B; this.scrape *= 1 - dt * 12;
    for (const l of this.hull) {
      const r = this.toWorld(l), x = this.p[0] + r[0], y = this.p[1] + r[1], z = this.p[2] + r[2], h = W.height(x, z);
      if (y >= h) continue;
      const e = .25, n = norm([W.height(x - e, z) - W.height(x + e, z), 2 * e, W.height(x, z - e) - W.height(x, z + e)]);
      this.hit(n, r, Math.min(.35, (h - y) * n[1]), this.velAt(r), 140000, 5200, .42, dt, l[1] > -.25 || Math.abs(n[1]) < .6 ? .8 : 0);
    }
    // ağaçlar ve iri kayalar: gövde kutusuna karşı
    const ci = Math.floor(this.p[0] / 16), cj = Math.floor(this.p[2] / 16), seen = new Set();
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      const g = W.grid.get(W.key(i, j)); if (!g) continue;
      for (const t of g.t) {
        const dx = t.x - this.p[0], dz = t.z - this.p[2]; if (dx * dx + dz * dz > (2.8 + t.trunk) ** 2 || seen.has(t)) continue; seen.add(t);
        const dy = clamp(0, t.y - this.p[1], t.y + 5 - this.p[1]), lx = dx * X[0] + dy * X[1] + dz * X[2], lz = dx * Z[0] + dy * Z[1] + dz * Z[2], ly = dx * Y[0] + dy * Y[1] + dz * Y[2];
        if (ly > 1.4 || ly < -1.2) continue;
        const bx = clamp(lx, -.94, .94), bz = clamp(lz, this.C.rear, this.C.front); let ex = bx - lx, ez = bz - lz, d = Math.hypot(ex, ez), pen, nl;
        if (d > t.trunk) continue;
        if (d < 1e-5) { const a = .94 - Math.abs(lx), b = (lz > 0 ? this.C.front : -this.C.rear) - Math.abs(lz); if (a < b) { nl = [-Math.sign(lx), 0, 0]; pen = a + t.trunk; } else { nl = [0, 0, -Math.sign(lz)]; pen = b + t.trunk; } }
        else { nl = [ex / d, 0, ez / d]; pen = t.trunk - d; }
        const r = this.toWorld([bx, clamp(ly, -.2, .3), bz]), v = this.velAt(r), n = norm(this.toWorld(nl));
        const vn = -dot(v, n); if (vn > 1.5) this.treeHit = { t, v: vn }; this.hit(n, r, Math.min(pen, .4), v, 420000, 15000, .35, dt, 1); t.bend = Math.min(1, t.bend + Math.max(0, -dot(v, n)) * .02);
      }
      for (const k of g.r) {
        if (k.ry < .45 || seen.has(k)) continue; const dx = k.x - this.p[0], dz = k.z - this.p[2], R = Math.min(k.rx, k.rz) * .92, dist = Math.hypot(dx, dz); if (dist > 2.6 + R) continue; seen.add(k);
        const dy = k.y + k.ry * .35 - this.p[1], lx = dx * X[0] + dy * X[1] + dz * X[2], lz = dx * Z[0] + dy * Z[1] + dz * Z[2], ly = dx * Y[0] + dy * Y[1] + dz * Y[2];
        const bx = clamp(lx, -.92, .92), by = clamp(ly, -.22, .42), bz = clamp(lz, this.C.rear + .03, this.C.front - .04), ex = bx - lx, ey = by - ly, ez = bz - lz, d = Math.hypot(ex, ey, ez), rr = Math.min(R, k.ry); if (d > rr || d < 1e-4) continue;
        const r = this.toWorld([bx, by, bz]); this.hit(norm(this.toWorld([ex, ey, ez])), r, Math.min(rr - d, .35), this.velAt(r), 260000, 11000, .4, dt, .9);
      }
    }
  }
}
