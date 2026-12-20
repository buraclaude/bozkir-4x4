// Görevler: kurtarma, kırılacak yük, az yakıt, yaban hayatı gözlemi. Ayrıca yol bulma, depo ve uzak ev yapıları.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bind, withFog } from './terrain.js';
import { Vehicle } from './physics.js';
import { VEHICLES } from './vehicles.js';
import { clamp, noise, rng } from './util.js';

export const MISSIONS = [
  { id: 'kurtar', name: 'Mahsur araç', pay: 800, note: 'Fırtınada batağa saplanan sürücüyü bul, vinçle (F) yola çek.' },
  { id: 'yuk', name: 'Kırılacak yük', pay: 700, note: 'Sandıkları uzaktaki eve götür. Sarsıntı ve çarpma ödemeyi düşürür.' },
  { id: 'yakit', name: 'Son damla', pay: 650, note: 'Az yakıtla uzaktaki eve var. Dolum yok, gazı idareli kullan.' },
  { id: 'gozlem', name: 'Sessiz gözlem', pay: 500, note: 'Sürüye yavaşça 45 m yaklaş, ürkütmeden 12 saniye izle.' }
];
// duvar dokusu: damar ve leke (adobe/taş için lekeli, ahşap için çizgili)
function grain(line) { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), im = x.createImageData(256, 256), p = 8; for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const u = i / 256 * p, v = j / 256 * p, n = line ? noise(u * 4, v * .5, 32) * .5 + noise(u * 8, v, 64) * .4 : noise(u, v, p) * .45 + noise(u * 4, v * 4, p * 4) * .35 + noise(u * 8, v * 8, p * 8) * .25, k = (j * 256 + i) * 4; im.data.fill(clamp(200 + n * 75, 0, 255), k, k + 3); im.data[k + 3] = 255; } x.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(line ? 1 : 2, line ? 2 : 2); t.anisotropy = 8; return t; }
const fur = (col, r, line) => bind(new THREE.MeshStandardMaterial({ color: col, roughness: r, map: grain(line), bumpMap: grain(line), bumpScale: 2.2 }), sh => { withFog(sh); /* yapı */ });
export class Missions {
  constructor(scene, world, terrain) { Object.assign(this, { scene, world, terrain, cur: null, npc: null }); this.props = new THREE.Group(); scene.add(this.props);
    this.mk = new THREE.Mesh(new THREE.CylinderGeometry(.55, .55, 60, 20, 1, true), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'varying float h;void main(){h=uv.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float h;void main(){gl_FragColor=vec4(1.,.36,.10,.42*pow(1.-h,1.6));}' })); this.mk.visible = false; scene.add(this.mk);
  }
  // Haritaya bağlı yerler: depo başlangıçta, ev üçüncü yolun uzak ucunda
  build() {
    const W = this.world, T = W.trails, m = this.props; while (m.children.length) m.remove(m.children[0]); this.nodes = null;
    const spot = (t, a, b) => { let best = null; for (let i = a; i < b; i += 4) { const p = t[i % t.length], q = t[(i + 3) % t.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = -(q[1] - p[1]) / l, nz = (q[0] - p[0]) / l; for (const s of [-1, 1]) { const x = p[0] + nx * 12 * s, z = p[1] + nz * 12 * s, h = W.height(x, z); let v = 0; for (const [u, w] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) v = Math.max(v, Math.abs(W.height(x + u, z + w) - h)); const n = W.nearestTrail(x, z); if (h < W.water + 1.2 || Math.hypot(n.x - x, n.z - z) < 9.5) continue; if (!best || v < best.v) best = { v, x, z, h, yaw: Math.atan2(-nx * s, -nz * s), tx: p[0], tz: p[1], t, i: i % t.length }; } } return best; };
    const L = T[0], t2 = T[2]; this.depot = spot(L, L.length - 40, L.length - 6); this.house = spot(t2, Math.round(t2.length * .45), Math.round(t2.length * .8)); this.mats ||= { wall: fur(0x9a7148, .9, true), stone: fur(0xa39a8e, .95), roof: fur(0x5a463a, .85, true), adobe: fur(0xd19a68, .95), win: new THREE.MeshStandardMaterial({ color: 0x20262a, emissive: 0xffa950, emissiveIntensity: 1.2, roughness: .2 }) };
    for (const [s, w, d] of [[this.depot, 7, 5], [this.house, 8, 6]]) if (s) this.cabin(s, w, d, !!W.M.desert);
  }
  cabin(s, w, d, adobe) {
    const W = this.world, g = new THREE.Group(), M = this.mats, by = {}, put = (k, geo, x, y, z, rx = 0, rz = 0) => { geo = geo.index ? geo.toNonIndexed() : geo; geo.rotateX(rx); geo.rotateZ(rz); geo.translate(x, y, z); (by[k] ||= []).push(geo); }, bx = (a, b, c) => new THREE.BoxGeometry(a, b, c), H = 2.7, wall = adobe ? 'adobe' : 'wall';
    put('stone', bx(w + .5, 3, d + .5), 0, -1.35, 0);
    if (adobe) { put('adobe', bx(w, H + .5, d), 0, H / 2 + .4, 0); for (const z of [-1, 1]) put('adobe', bx(w + .1, .35, .25), 0, H + .75, z * (d / 2 - .1)); for (const x of [-1, 1]) put('adobe', bx(.25, .35, d + .1), x * (w / 2 - .1), H + .75, 0); for (let i = 0; i < 8; i++) { const c = new THREE.CylinderGeometry(.07, .07, d + .9, 8); c.rotateX(Math.PI / 2); put('wall', c, -w / 2 + .5 + i * (w - 1) / 7, H + .25, 0); } put('wall', bx(w * .7, .06, 2.2), 0, 2.45, d / 2 + 1.1); for (const x of [-1, 1]) put('wall', new THREE.CylinderGeometry(.06, .07, 2.5, 8), x * w * .33, 1.2, d / 2 + 2.1); }
    else {
      const n = 11, r = H / n / 2 * 1.08; for (let i = 0; i < n; i++) { const y = .15 + (i + .5) * H / n; for (const z of [-1, 1]) { const c = new THREE.CylinderGeometry(r, r, w + .5, 10); c.rotateZ(Math.PI / 2); put('wall', c, 0, y, z * d / 2); } for (const x of [-1, 1]) { const c = new THREE.CylinderGeometry(r, r, d + .5, 10); c.rotateX(Math.PI / 2); put('wall', c, x * w / 2, y + r * .9, 0); } }
      const rh = 1.9, a = Math.atan2(rh, d / 2 + .6), l = Math.hypot(rh, d / 2 + .6); for (const z of [-1, 1]) put('roof', bx(w + 1.3, .16, l + .1), 0, H + .2 + rh / 2, z * (d / 4 + .3), z * a); for (const x of [-1, 1]) { const t = new THREE.Shape(); t.moveTo(-d / 2, 0); t.lineTo(d / 2, 0); t.lineTo(0, rh * .92); const e = new THREE.ExtrudeGeometry(t, { depth: .16, bevelEnabled: false }); e.rotateY(Math.PI / 2); put('wall', e, x * (w / 2) - .08, H + .18, 0); } put('stone', bx(.8, 2.6, .8), w * .28, H + 1.9, -d * .18); if (W.season?.snow) { /* kar örtüsü gölgelendiricide yok */ }
    }
    put('roof', bx(1.05, 2.1, .12), -w * .22, 1.2, d / 2 + .14); for (const x of [.12, .34]) { put('roof', bx(1.0, .95, .1), w * x, 1.65, d / 2 + .13); put('win', bx(.84, .78, .12), w * x, 1.65, d / 2 + .14); }
    for (const k in by) { const o = new THREE.Mesh(mergeGeometries(by[k].map(q => { for (const n of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(n)) q.deleteAttribute(n); return q; })), M[k]); o.castShadow = o.receiveShadow = true; g.add(o); }
    g.position.set(s.x, s.h + .25, s.z); g.rotation.y = s.yaw; this.props.add(g);
    // gövdenin çarpabileceği daireler
    const c = Math.cos(s.yaw), n = Math.sin(s.yaw); for (let i = 0; i <= 3; i++) for (let j = 0; j <= 2; j++) { const u = -w / 2 + 1 + i * (w - 2) / 3, v = -d / 2 + 1 + j * (d - 2) / 2; W.addSolid({ x: s.x + u * c + v * n, z: s.z - u * n + v * c, y: s.h - 1, s: 1, v: 2, trunk: 1.15, bend: 0, prop: true }); }
    W.trees.filter(t => !t.prop && Math.hypot(t.x - s.x, t.z - s.z) < w * .5 + 3.2).forEach(t => W.drop?.(t));
  }
  // Yollar üzerinde en kısa rota (nokta listesi)
  route(ax, az, bx, bz) {
    const T = this.world.trails; if (!this.nodes) { const N = this.nodes = []; T.forEach((t, k) => { const o = N.length; t.forEach((p, i) => N.push({ x: p[0], z: p[1], e: [], k })); for (let i = 1; i < t.length; i++) { N[o + i].e.push(o + i - 1); N[o + i - 1].e.push(o + i); } if (k === 0) { N[o].e.push(o + t.length - 1); N[o + t.length - 1].e.push(o); } else for (const i of [o, o + t.length - 1]) { let b = -1, bd = 26; N.forEach((n, j) => { if (n.k === k) return; const d = Math.hypot(n.x - N[i].x, n.z - N[i].z); if (d < bd) { bd = d; b = j; } }); if (b >= 0) { N[i].e.push(b); N[b].e.push(i); } } }); }
    const N = this.nodes, near = (x, z) => { let b = 0, d = 1e9; N.forEach((n, i) => { const q = (n.x - x) ** 2 + (n.z - z) ** 2; if (q < d) { d = q; b = i; } }); return b; }, s = near(ax, az), e = near(bx, bz), from = new Int32Array(N.length).fill(-1), Q = [s]; from[s] = s; for (let h = 0; h < Q.length && from[e] < 0; h++) for (const j of N[Q[h]].e) if (from[j] < 0) { from[j] = Q[h]; Q.push(j); } const P = []; if (from[e] >= 0) for (let i = e; ; i = from[i]) { P.push([N[i].x, N[i].z]); if (i === s) break; } return P.reverse();
  }
  night(on) { if (this.mats) { this.mats.win.emissiveIntensity = on ? 1.6 : .04; } }
  static len(P) { let l = 0; for (let i = 1; i < P.length; i++) l += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); return l; }
  // Saplanma yeri: yoldan 10-13 m içeride, düzgün ve susuz
  mire(n) {
    const W = this.world, T = W.trails[0], r = rng(91 + n * 17 + W.map * 5), t = {}; for (let k = 0; k < 240; k++) { const i = Math.floor((.18 + r() * .62) * T.length), p = T[i], q = T[i + 3], l = Math.hypot(q[0] - p[0], q[1] - p[1]), s = r() < .5 ? -1 : 1, d = 10 + r() * 3, nx = -(q[1] - p[1]) / l * s, nz = (q[0] - p[0]) / l * s, x = p[0] + nx * d, z = p[1] + nz * d, h = W.height(x, z), near = W.nearestTrail(x, z); if (h < W.water + .8 || Math.hypot(near.x - x, near.z - z) < 9 || Math.abs(h - W.height(p[0], p[1])) > 1.3 || Math.abs(W.height(x + nx * 2, z + nz * 2) - W.height(x - nx * 2, z - nz * 2)) > .9) continue;
      let ok = true; for (let a = -1; a <= 1 && ok; a++) for (let b = -1; b <= 1 && ok; b++) { const g = W.near(x + a * 16, z + b * 16); if (g) for (const o of [...g.t, ...g.r]) { const ex = o.x - x, ez = o.z - z, f = -(ex * nx + ez * nz), w = Math.abs(ex * nz - ez * nx); if (f > -4 && f < 13 && w < 2.6 + (o.trunk || o.rx || 0)) ok = false; } } if (ok) return { x, z, yaw: Math.atan2(nx, nz) + (r() - .5) * .5, tx: p[0], tz: p[1] }; Object.assign(t, { x, z, yaw: Math.atan2(nx, nz), tx: p[0], tz: p[1] }); }
    return t;
  }
  // api: { veh, say, beep, npcCar(i), animals }
  async start(i, veh, level, npcCar) {
    this.stop(veh); const D = MISSIONS[i], W = this.world, lv = Math.min(level, 5), H = this.house; const c = this.cur = { i, ...D, pay: Math.round(D.pay * (1 + lv * .12) / 10) * 10, lv, t: 0, hp: 100, see: 0, stage: 0 };
    if (D.id === 'kurtar') { const s = this.mire(level), k = (VEHICLES.indexOf(veh.spec) + 1 + level % 2) % 3; c.target = { x: s.tx, z: s.tz }; c.s = s; this.npcM = await npcCar(k); const n = this.npc = new Vehicle(W, VEHICLES[k], {}); n.reset(s.x, s.z, s.yaw); n.running = false; n.bog = .17 + lv * .012; n.npc = null; c.from = [s.x, s.z]; veh.npc = n; this.npcM.show(true); }
    if (D.id === 'yuk') { veh.cargo = 240; c.target = { x: H.tx, z: H.tz }; }
    if (D.id === 'yakit') { c.target = { x: H.tx, z: H.tz }; }
    c.path = c.target ? this.route(veh.p[0], veh.p[2], c.target.x, c.target.z) : []; c.len = Missions.len(c.path); if (D.id === 'yakit') veh.fuel = c.fuel = +(c.len / 1000 * this.perKm(veh) * (1.4 - lv * .04)).toFixed(1); return c;
  }
  perKm(veh) { return .42 * (veh.C.mass / 2250) ** .6 * (veh.up.eng ? 1.1 : 1) * (this.world.season.desert ? 1.15 : 1); }
  stop(veh) { this.cur = null; this.mk.visible = false; veh.cargo = 0; veh.npc = null; if (veh.winch?.veh) veh.winch = null; if (this.npcM) this.npcM.show(false); this.npc = this.npcM = null; }
  // iki aracın gövdesi birbirine girmesin: her araç üç daireyle temsil edilir
  bump(a, b) { for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) { const at = (v, k) => v.toWorld([0, .1, (v.C.front + v.C.rear) / 2 + k * ((v.C.front - v.C.rear) / 2 - .92)]), r = at(a, i), s = at(b, j), d = [a.p[0] + r[0] - b.p[0] - s[0], 0, a.p[2] + r[2] - b.p[2] - s[2]], l = Math.hypot(d[0], d[2]), pen = 1.86 - l; if (pen <= 0 || l < .01 || Math.abs(a.p[1] - b.p[1]) > 1.8) continue; const n = [d[0] / l, 0, d[2] / l], va = a.velAt(r), vb = b.velAt(s), vn = (va[0] - vb[0]) * n[0] + (va[2] - vb[2]) * n[2], f = clamp(160000 * pen - 9000 * vn, 0, 160000), k = Math.sqrt(Math.min(1, pen)); void k; (a.ext ||= []).push([n.map(v => v * f), r]); (b.ext ||= []).push([n.map(v => -v * f), s]); if (vn < -1.2) { a.impact = Math.max(a.impact, -vn); a.dent(r.map((v, q) => v - n[q] * .9), n, -vn); } } }
  step(dt, veh) { const n = this.npc; if (!n) return; if (Math.hypot(n.p[0] - veh.p[0], n.p[2] - veh.p[2]) > 120 && n.rest > 2) return; this.bump(veh, n); n.step(dt, this.idle ||= { throttle: 0, brake: 0, steer: 0, hand: 0 }); n.rest = Math.hypot(...n.v) < .05 ? (n.rest || 0) + dt : 0; }
  // Her karede; biten görevde { ok, pay, text } döner
  update(dt, veh, animals) {
    const c = this.cur, n = this.npc; if (n) { n.basis(); for (const w of n.wheels) w.vis = w.ext; } if (!c) return null; c.t += dt; const near = t => Math.hypot(t.x - veh.p[0], t.z - veh.p[2]); let goal = c.target; c.info = '';
    if (c.id === 'kurtar') {
      const d = Math.hypot(n.p[0] - c.from[0], n.p[2] - c.from[1]), tr = this.world.nearestTrail(n.p[0], n.p[2]), off = Math.hypot(tr.x - n.p[0], tr.z - n.p[2]); n.bog = (.17 + c.lv * .012) * clamp(1 - (d - 1.5) / 4, 0, 1); goal = { x: n.p[0], z: n.p[2] }; c.info = near(goal) > 32 ? 'Mahsur araca git' : veh.winch?.veh ? `${veh.winch.len < 3.2 ? 'Geri git' : 'Çekiliyor'}, yola ${Math.max(0, off - 6).toFixed(1).replace('.', ',')} m` : 'Burnunu araca dön, F ile vinci bağla';
      if (off < 6 || d > 18) return this.done(true, 'Sürücü yola çıktı');
    } else if (c.id === 'yuk') {
      const g = Math.hypot(veh.g[0], veh.g[1], veh.g[2]), sh = Math.max(0, g - .6); c.hp -= Math.min(6, sh * 16 * dt + (veh.impact > 1.6 ? (veh.impact - 1.2) * .8 * Math.min(1, dt * 30) : 0)); if (veh.B[1][1] < .3) c.hp -= 25 * dt; c.info = `Yük %${Math.max(0, Math.round(c.hp))}`; if (c.hp <= 0) return this.done(false, 'Yük kırıldı'); if (near(c.target) < 9 && Math.abs(veh.speed) < 1.5) { c.pay = Math.round(c.pay * (.3 + .7 * c.hp / 100) / 10) * 10; return this.done(true, `Yük %${Math.round(c.hp)} sağlam ulaştı`); } if (near(c.target) < 14) c.info = 'Kapının önünde dur';
    } else if (c.id === 'yakit') {
      c.info = `Yakıt ${veh.fuel.toFixed(2).replace('.', ',')} L`; if (veh.fuel <= 0) return this.done(false, 'Yakıt yolda bitti'); if (near(c.target) < 9 && Math.abs(veh.speed) < 1.5) return this.done(true, `${veh.fuel.toFixed(2).replace('.', ',')} L yakıtla vardın`);
    } else {
      const a = animals.list.filter(q => q.deer && q.st !== 'flee' && q.st !== 'down' && q.p[0] < 1e5).sort((p, q) => near({ x: p.p[0], z: p.p[2] }) - near({ x: q.p[0], z: q.p[2] }))[0]; goal = a ? { x: a.p[0], z: a.p[2] } : null; const d = goal ? near(goal) : 1e9; if (d < 45) c.see += dt; else c.see = Math.max(0, c.see - dt * .3); c.info = !goal ? 'Sürü kaçtı, yeni iz ara' : d < 45 ? `İzleniyor ${Math.min(12, c.see).toFixed(0)}/12 sn` : 'Yavaş yaklaş'; if (c.see >= 12) return this.done(true, 'Sürüyü ürkütmeden izledin');
    }
    this.goal = goal; this.mk.visible = !!goal && near(goal) > 18; if (goal) this.mk.position.set(goal.x, this.world.height(goal.x, goal.z) + 30, goal.z); return null;
  }
  done(ok, text) { const c = this.cur; this.cur = null; this.mk.visible = false; return { ok, pay: ok ? c.pay : 0, text, i: c.i }; }
}
