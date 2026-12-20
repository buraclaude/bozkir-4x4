// Kuş sürüsü: aracın çevresinde dolaşan, kanat çırpan ve süzülen siluetler
import * as THREE from 'three';
import { U, bind, withFog } from './terrain.js';
import { mesh } from './car.js';
import { clamp, lerp } from './util.js';
export class Birds {
  constructor(scene) {
    const n = 26, g = new THREE.InstancedBufferGeometry(), s = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) s[i] = Math.random(); this.n = n;
    // x: kanat açıklığı, z: gövde boyu, y: 1 ise kanat ucu
    const T = [[0, 0, .5], [-.09, 0, -.1], [.09, 0, -.1], [-.09, 0, -.1], [0, 0, -.55], [.09, 0, -.1], [.04, 0, .18], [.04, 0, -.16], [.55, .5, .06], [.55, .5, .06], [.04, 0, -.16], [1.05, 1, -.16], [-.04, 0, .18], [-.55, .5, .06], [-.04, 0, -.16], [-.55, .5, .06], [-1.05, 1, -.16], [-.04, 0, -.16]];
    g.setAttribute('position', new THREE.Float32BufferAttribute(T.flat(), 3)); g.setAttribute('aS', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = n; this.c = { value: new THREE.Vector3() }; this.a = { value: 0 };
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uTime: U.uTime, uFogCol: U.uFogCol, uC: this.c, uA: this.a }, vertexShader: `attribute vec4 aS; uniform float uTime; uniform vec3 uC; varying float vD;
      void main(){ float g=floor(aS.w*3.); float t=uTime*(.11+.02*g)+g*2.1+aS.x*.55; float R=34.+g*17.+aS.y*9.; vec3 c=uC+vec3(cos(t)*R,20.+g*8.+aS.z*7.+sin(uTime*.5+aS.x*9.)*2.,sin(t*1.27)*R);
      vec3 f=normalize(vec3(-sin(t)*R,0.,cos(t*1.27)*1.27*R)),r=vec3(f.z,0.,-f.x); float gl=smoothstep(-.2,.5,sin(uTime*.7+aS.y*20.)); float fp=sin(uTime*(9.+aS.z*3.)+aS.x*30.)*gl;
      vec3 p=position*vec3(1.,0.,1.)*.42; p.y=position.y*(.13+.42*fp)*(1.-.3*position.y)*.6; p.x*=1.-.18*abs(fp)*position.y; vec3 w=c+r*p.x+f*p.z+vec3(0.,p.y,0.); vD=distance(w,cameraPosition); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`, fragmentShader: `uniform vec3 uFogCol; varying float vD; void main(){ gl_FragColor=vec4(mix(vec3(.02,.02,.022),uFogCol,1.-exp(-vD*.004)),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` })); this.m.frustumCulled = false; scene.add(this.m); this.p = new THREE.Vector3();
  }
  update(p, dt, on, snow) { this.m.visible = on; if (!on) return; if (this.c.value.distanceTo(p) > 400) this.c.value.copy(p); this.c.value.lerp(this.p.copy(p), 1 - Math.exp(-dt * .12)); this.m.geometry.instanceCount = snow ? 9 : this.n; }
}
// ---------------- yaban hayatı: geyik/ceylan sürüsü ve tavşanlar
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
// yuvarlak uçlu koni (kapsül) uzaklığı
const cone = (a, b, ra, rb) => { const d = b.map((v, i) => v - a[i]), l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2; return (x, y, z) => { const t = clamp(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / l2, 0, 1); return Math.hypot(x - a[0] - d[0] * t, y - a[1] - d[1] * t, z - a[2] - d[2] * t) - lerp(ra, rb, t); }; };
const ell = (c, r) => (x, y, z) => { const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], e = (z - c[2]) / r[2], k = Math.hypot(a, b, e); return (k - 1) * Math.min(...r); };
const sm = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
const blend = (parts, k) => (x, y, z) => { const X = Math.abs(x); let d = 1e9; for (const p of parts) d = sm(d, p(X, y, z), k); return d; };
function tint(g, f) { const p = g.attributes.position, n = g.attributes.normal, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) c.set(f(p.getX(i), p.getY(i), p.getZ(i), n.getY(i)), i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; }
const mix3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], clamp(t, 0, 1)));
function deerGeo() {
  const body = mesh(blend([ell([0, 1.02, .30], [.19, .25, .34]), ell([0, 1.02, -.08], [.185, .225, .42]), ell([0, 1.06, -.46], [.175, .22, .27]), ell([.095, .93, -.50], [.085, .24, .19]), ell([.095, .93, .36], [.07, .21, .14]), cone([.10, .84, -.50], [.10, .70, -.50], .085, .062), cone([.09, .84, .37], [.085, .70, .37], .065, .048), cone([0, 1.08, .46], [0, 1.50, .79], .15, .078), ell([0, 1.60, .88], [.072, .085, .11]), cone([0, 1.58, .93], [0, 1.515, 1.10], .062, .036), cone([.06, 1.65, .83], [.15, 1.73, .77], .022, .036), cone([.15, 1.73, .77], [.205, 1.785, .75], .036, .010), cone([0, 1.13, -.70], [0, 1.0, -.79], .035, .025)], .10), [-.30, .62, -.92], [.30, 1.84, 1.20], .024);
  const up = h => mesh(blend([cone([0, 0, 0], [0, -.36, h ? -.04 : .01], h ? .066 : .050, h ? .033 : .030), cone([0, -.34, h ? -.04 : .01], [0, -.37, h ? -.045 : .01], .034, .034)], .02), [-.10, -.43, -.14], [.10, .10, .11], .014), lo = mesh(blend([cone([0, .015, 0], [0, -.10, 0], .034, .021), cone([0, -.10, 0], [0, -.33, 0], .021, .019), cone([0, -.33, 0], [0, -.37, .012], .025, .022), cone([0, -.375, .012], [0, -.41, .03], .022, .028)], .02), [-.06, -.46, -.06], [.06, .05, .08], .012);
  const hn = []; for (const s of [-1, 1]) for (const c of [[[.035, 1.66, .86], [.12, 1.84, .80], [.21, 2.03, .82], [.17, 2.18, .93]], [[.10, 1.80, .81], [.11, 1.88, .95]], [[.19, 1.98, .81], [.30, 2.08, .74]]]) hn.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(c.map(p => V3(p[0] * s, p[1], p[2]))), 12, .013, 6));
  const gz = [-1, 1].map(s => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[.03, 1.66, .87], [.05, 1.82, .80], [.07, 1.96, .78]].map(p => V3(p[0] * s, p[1], p[2]))), 12, .014, 7));
  return { body, uf: up(0), uh: up(1), lo, hn, gz };
}
function hareGeo() {
  const body = mesh(blend([ell([0, .15, -.06], [.085, .095, .15]), ell([0, .15, .08], [.062, .075, .09]), ell([0, .225, .175], [.042, .046, .065]), cone([.018, .255, .15], [.036, .37, .10], .017, .013), ell([0, .17, -.21], [.03, .035, .03]), ell([.065, .11, -.10], [.035, .065, .075])], .03), [-.13, .02, -.27], [.13, .40, .27], .010);
  const leg = mesh(blend([cone([0, 0, 0], [0, -.085, .01], .022, .013), cone([0, -.085, 0], [0, -.09, .045], .013, .012)], .01), [-.04, -.12, -.04], [.04, .035, .07], .007);
  return { body, leg };
}
const G = {};
export class Animals {
  constructor(scene, world, terrain) {
    this.scene = scene; this.world = world; this.terrain = terrain; this.list = []; this.hitMsg = null; this.seen = 1e9;
    G.d ||= deerGeo(); G.h ||= hareGeo();
    this.mat = bind(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), sh => { withFog(sh); // kürk: boy yönünde uzayan tüy gürültüsü renk ve normali bozar, kenarda yumuşak parlama
      sh.vertexShader = 'varying vec3 vFur;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFur=position;');
      sh.fragmentShader = `varying vec3 vFur; float fh(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
        float fn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(fh(i),fh(i+vec3(1,0,0)),f.x),mix(fh(i+vec3(0,1,0)),fh(i+vec3(1,1,0)),f.x),f.y),mix(mix(fh(i+vec3(0,0,1)),fh(i+vec3(1,0,1)),f.x),mix(fh(i+vec3(0,1,1)),fh(i+vec3(1,1,1)),f.x),f.y),f.z);}
        ` + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat fu=fn(vFur*vec3(210.,120.,55.)),fb=fn(vFur*vec3(17.,15.,8.)),ff=fn(vFur*vec3(90.,60.,26.)); diffuseColor.rgb*=.56+.34*fu+.26*fb+.22*ff;')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(normal+.34*(vec3(fu,ff,fn(vFur*vec3(150.,90.,40.)+9.))-.5));'); });
    this.horn = bind(new THREE.MeshStandardMaterial({ color: 0x4a3826, roughness: .7 }), sh => { withFog(sh); /* boynuz */ }); this.eye = new THREE.MeshStandardMaterial({ color: 0x0a0806, roughness: .12 });
  }
  // Mevsim ve haritaya göre renk: kışın gri kürk ve beyaz tavşan, çölde kum rengi ceylan
  set(season) {
    for (const a of this.list) this.scene.remove(a.o); this.list = []; const dz = !!season.desert, sn = !!season.snow;
    const C = dz ? [[.50, .30, .15], [.82, .74, .62]] : sn ? [[.20, .16, .125], [.40, .36, .30]] : [[.235, .115, .052], [.46, .36, .25]], H = sn ? [[.74, .75, .77], [.86, .86, .87]] : dz ? [[.46, .34, .21], [.74, .66, .54]] : [[.24, .17, .10], [.52, .45, .36]];
    const bt = tint(G.d.body.clone(), (x, y, z, ny) => z > 1.055 ? [.03, .025, .02] : mix3(C[0], C[1], Math.max(clamp(-ny * 1.6 - .1, 0, 1) * (y < 1.1 ? 1 : .5), z < -.70 ? 1 : 0))), lg = g => tint(g.clone(), (x, y) => mix3(C[0], [.05, .035, .025], y < -.375 ? 1 : .1)), uf = lg(G.d.uf), uh = lg(G.d.uh), lo = lg(G.d.lo);
    const hb = tint(G.h.body.clone(), (x, y, z, ny) => y > .345 ? [.06, .05, .04] : mix3(H[0], H[1], Math.max(-ny * 1.5, z < -.215 ? 1.5 : 0))), hl = tint(G.h.leg.clone(), () => H[0]);
    const M = (g, m, p, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; p.add(o); return o; };
    for (let i = 0; i < 9; i++) {
      const deer = i < 5, o = new THREE.Group(), b = new THREE.Group(), a = { deer, o, b, legs: [], g: deer ? 0 : i, p: [1e6, 0, 0], yaw: 0, sp: 0, want: 0, ph: i, st: 'graze', t: 0, dist: 0, tilt: 0, head: 0 }; o.add(b);
      if (deer) {
        const n = new THREE.Group(); M(bt, this.mat, n); if (i < 2 && !(sn && i)) for (const h of dz ? G.d.gz : G.d.hn) M(h, this.horn, n); for (const s of [-1, 1]) { const e = M(new THREE.SphereGeometry(.013, 10, 8), this.eye, n, s * .068, 1.625, .90); e.castShadow = false; } b.add(n); a.s = (dz ? .74 : .92) * (i < 2 ? 1.06 : i === 4 ? .72 : .95);
        for (const [x, z, h] of [[.085, .37, 0], [-.085, .37, 0], [.10, -.51, 1], [-.10, -.51, 1]]) { const u = new THREE.Group(), l = new THREE.Group(); u.position.set(x, .78, z); l.position.set(0, -.355, h ? -.04 : .01); M(h ? uh : uf, this.mat, u); M(lo, this.mat, l); u.add(l); b.add(u); a.legs.push({ u, l, h }); }
      } else { M(hb, this.mat, b); for (const s of [-1, 1]) M(new THREE.SphereGeometry(.007, 8, 6), this.eye, b, s * .038, .235, .19); a.s = 1.15; for (const [x, z, h] of [[.035, .11, 0], [-.035, .11, 0], [.06, -.10, 1], [-.06, -.10, 1]]) { const u = new THREE.Group(); u.position.set(x, .105, z); M(hl, this.mat, u); b.add(u); a.legs.push({ u, h }); } }
      o.scale.setScalar(a.s); o.visible = false; this.scene.add(o); this.list.push(a);
    }
    this.cool = [];
  }
  ok(x, z) { const W = this.world, h = W.height(x, z); return Math.abs(x) < 1150 && Math.abs(z) < 1150 && h > W.water + .4 && Math.abs(W.height(x + 2, z) - h) < 1.5 && Math.abs(W.height(x, z + 2) - h) < 1.5; }
  place(a, v, near) {
    const head = Math.atan2(v.B[2][0], v.B[2][2]); for (let k = 0; k < 8; k++) {
      const mate = a.deer && this.list.find(q => q !== a && q.deer && Math.hypot(q.p[0] - v.p[0], q.p[2] - v.p[2]) < 190); let x, z; if (mate) { x = mate.p[0] + (Math.random() - .5) * 14; z = mate.p[2] + (Math.random() - .5) * 14; }
      else { const an = head + (Math.random() - .5) * 2.2, d = near ? near : (a.deer ? 85 : 38) + Math.random() * 70; x = v.p[0] + Math.sin(an) * d; z = v.p[2] + Math.cos(an) * d; }
      if (!this.ok(x, z)) continue; a.p = [x, this.world.height(x, z), z]; a.yaw = Math.random() * 6.28; a.st = 'graze'; a.t = 2 + Math.random() * 5; a.sp = a.want = 0; a.runs = Math.random() < (a.deer ? .45 : .6); return true;
    } return false;
  }
  update(dt, v) {
    const W = this.world, sp = Math.hypot(v.v[0], v.v[2]), noise = sp * 1.9 + (v.running ? v.rpm / 700 : 0); this.seen = 1e9;
    for (const a of this.list) {
      let dx = a.p[0] - v.p[0], dz = a.p[2] - v.p[2], d = Math.hypot(dx, dz); if (d > 240) { a.o.visible = false; if ((a.wait = (a.wait || 0) - dt) > 0) continue; a.wait = 1.5 + Math.random() * 3; if (!this.place(a, v)) continue; dx = a.p[0] - v.p[0]; dz = a.p[2] - v.p[2]; d = Math.hypot(dx, dz); }
      const fear = a.deer ? 14 + noise : 5 + noise * .55; a.t -= dt; let turn = null;
      if (a.st === 'down') { a.want = 0; a.tilt = Math.min(1.35, a.tilt + dt * 5); if (a.t < 0) { a.st = 'flee'; a.t = 7; } }
      else {
        a.tilt *= Math.exp(-dt * 4);
        if (a.st !== 'flee' && d < fear) { a.st = 'flee'; a.t = 4 + Math.random() * 3; a.way = Math.atan2(dx, dz); // bazıları yolun önünden karşıya atlar
          if (a.runs && sp > 4 && d > 13) { const c = Math.atan2(v.v[0], v.v[2]), side = dx * Math.cos(c) - dz * Math.sin(c); a.way = c - Math.sign(side) * 1.25; a.cross = true; } a.runs = false; if (a.deer) for (const q of this.list) if (q.deer && q.st !== 'flee' && q.st !== 'down' && Math.hypot(q.p[0] - a.p[0], q.p[2] - a.p[2]) < 25) { q.st = 'flee'; q.t = a.t; q.way = a.way + (Math.random() - .5) * .4; } }
        else if (a.st !== 'flee' && d < fear * 1.7) { a.st = 'alert'; a.t = 1.2; }
        if (a.st === 'flee') { a.want = a.deer ? 12.5 : 9.5; turn = a.cross && a.t > 3 ? a.way : Math.atan2(dx, dz) * 1; if (!a.cross || a.t <= 3) { a.way += Math.atan2(Math.sin(turn - a.way), Math.cos(turn - a.way)) * dt * 1.5; turn = a.way; } if (!a.deer) turn += Math.sin(a.t * 5) * .8; if (a.t < 0) { a.cross = false; if (d > fear * 1.5) { a.st = 'alert'; a.t = 2; } else a.t = 2; } }
        else if (a.st === 'alert') { a.want = 0; if (a.t < 0) { a.st = 'graze'; a.t = 3; } }
        else if (a.t < 0) { a.t = 2 + Math.random() * 6; a.want = Math.random() < .5 ? (a.deer ? .9 : 1.4) : 0; a.way = a.yaw + (Math.random() - .5) * 2; } else if (a.want) turn = a.way;
      }
      a.sp += clamp(a.want - a.sp, -dt * 9, dt * (a.deer ? 11 : 16)); if (turn !== null) a.yaw += clamp(Math.atan2(Math.sin(turn - a.yaw), Math.cos(turn - a.yaw)), -dt * 4, dt * 4);
      if (a.sp > .05) {
        const s = Math.sin(a.yaw), c = Math.cos(a.yaw); const g = W.near(a.p[0] + s * 3, a.p[2] + c * 3); if (g) for (const t of g.t) { const ex = t.x - a.p[0], ez = t.z - a.p[2], f = ex * s + ez * c, l = ex * c - ez * s; if (f > 0 && f < 4.5 && Math.abs(l) < t.trunk + .6) a.yaw -= Math.sign(l || 1) * dt * 5; }
        if (!this.ok(a.p[0] + s * 4, a.p[2] + c * 4)) { a.yaw += dt * 6; a.way = a.yaw; a.cross = false; } else { a.p[0] += s * a.sp * dt; a.p[2] += c * a.sp * dt; }
      }
      // çarpışma: hayvan tökezler, araç hasar alır; küçükler kenara sıçrar
      const B = v.B, lx = dx * B[0][0] + dz * B[0][2], lz = dx * B[2][0] + dz * B[2][2], r = a.deer ? .3 : .12; if (Math.abs(lx) < .95 + r && lz < v.C.front + r + .1 && lz > v.C.rear - r) {
        const sd = Math.sign(lx) || 1; a.p[0] += B[0][0] * sd * dt * 9; a.p[2] += B[0][2] * sd * dt * 9; if (a.deer && sp > 4 && a.st !== 'down') { a.st = 'down'; a.t = 2.6; a.sp = 0; const k = 85 / v.C.mass; v.v = v.v.map(q => q * (1 - k * 2)); v.impact = Math.max(v.impact, sp * .5); if (lz > 1) v.dent(v.toWorld([clamp(lx, -.8, .8), .05, v.C.front]), B[2].map(q => -q), sp * .45); this.hitMsg = 'Hayvana çarptın. Sesi duyunca yavaşla'; } else if (!a.deer && a.st !== 'flee') { a.st = 'flee'; a.t = 4; a.way = Math.atan2(dx, dz); } }
      if (a.deer && a.st !== 'flee' && a.st !== 'down') this.seen = Math.min(this.seen, d);
      // ---- poz
      const h = W.ground(a.p[0], a.p[2]); a.p[1] += (h - a.p[1]) * Math.min(1, dt * 14); a.o.visible = d < 235; if (!a.o.visible) continue; const s = Math.sin(a.yaw), c = Math.cos(a.yaw), run = clamp((a.sp - 2) / 5, 0, 1), stride = a.deer ? lerp(1.5, 3.4, run) : lerp(.5, 1.7, run); a.ph += a.sp * dt / stride * 6.283; const e = .8 * a.s, pt = -Math.atan2(W.ground(a.p[0] + s * e, a.p[2] + c * e) - W.ground(a.p[0] - s * e, a.p[2] - c * e), 2 * e), mv = clamp(a.sp, 0, 1), hop = Math.max(0, Math.sin(a.ph)) * run;
      a.o.position.set(a.p[0], a.p[1] + hop * (a.deer ? .22 : .16) + a.tilt * .12, a.p[2]); a.o.rotation.set(pt + Math.cos(a.ph) * .11 * run, a.yaw, a.tilt, 'YXZ');
      a.head += ((a.deer && a.st === 'graze' && !a.want ? 1 : 0) - a.head) * Math.min(1, dt * 3); if (a.deer) { a.b.children[0].rotation.x = a.head * .20; a.b.children[0].position.y = -a.head * .07; }
      a.legs.forEach((L, i) => { const off = run > .5 ? (L.h ? 2.6 : 0) + (i % 2) * .5 : (i === 0 || i === 3 ? 0 : Math.PI), A = (a.deer ? lerp(.36, .85, run) : .95) * mv, q = a.ph + off, an = A * Math.sin(q) + (a.tilt > .3 ? (L.h ? .6 : -.6) : 0); L.u.rotation.x = -an; if (L.l) L.l.rotation.x = Math.max(0, Math.cos(q)) * lerp(.7, 1.5, run) * mv * (L.h ? 1 : 1) + (a.tilt > .3 ? .8 : 0); });
      // ayak izi: yumuşak zeminde kalıcı
      a.dist += a.sp * dt; const st = a.deer ? lerp(.62, 1.7, run) : lerp(.3, .85, run); if (a.dist > st && d < 58) { a.dist = 0; const u = W.surface(a.p[0], a.p[2], this.sf ||= {}); if (u.sink > .02 || W.season.snow) { const k = a.deer ? 1 : .5, dp = Math.min(.07, .02 + u.sink * .5) * k; for (const [x, z] of run > .5 ? [[.09, .3], [-.08, .2], [.1, -.3], [-.1, -.4]] : [[(a.f = -(a.f || 1)) * .10, .3], [a.f * .10, .1]]) this.terrain.print(a.p[0] + c * x * k + s * z * k, a.p[2] - s * x * k + c * z * k, a.yaw, .075 * k, .055 * k, dp); } }
    }
  }
}
