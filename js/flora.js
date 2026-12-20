// Ağaçlar, çalılar, kayalar: yakında gerçek geometri, uzakta pişirilmiş görüntü
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U, bind, withFog, FOG_PARS } from './terrain.js';
import { needleTexture, leafTexture, barkTexture } from './textures.js';
import { rng, noise } from './util.js';

class Geo { constructor() { this.p = []; this.n = []; this.u = []; this.i = []; }
  v(p, n, u, v) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.u.push(u, v); return this.p.length / 3 - 1; }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setIndex(this.i); return g; } }
const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
function tube(g, a, b, ra, rb, sides, va, vb) {
  const d = b.clone().sub(a).normalize(), s = Math.abs(d.y) > .95 ? V(1, 0, 0).cross(d).normalize() : UP.clone().cross(d).normalize(), t = d.clone().cross(s); const i0 = g.p.length / 3;
  for (let k = 0; k <= sides; k++) { const an = k / sides * 6.28319, n = s.clone().multiplyScalar(Math.cos(an)).addScaledVector(t, Math.sin(an)); g.v(a.clone().addScaledVector(n, ra), n, k / sides * 2, va); g.v(b.clone().addScaledVector(n, rb), n, k / sides * 2, vb); }
  for (let k = 0; k < sides; k++) { const q = i0 + k * 2; g.i.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
}
function spruce(seed) {
  const r = rng(seed), b = new Geo(), l = new Geo(), H = 15; let prev = V(0, -.4, 0);
  for (let i = 1; i <= 6; i++) { const y = H * i / 6, p = V((r() - .5) * .12, y, (r() - .5) * .12); tube(b, prev, p, .2 * (1 - (i - 1) / 6.2) + .015 + (i === 1 ? .06 : 0), .2 * (1 - i / 6.2) + .012, 8, (i - 1) * 1.2, i * 1.2); prev = p; }
  for (let y = 1.1, k = 0; y < H - .15; k++) {
    const t = y / H, len = (3.3 * Math.pow(1 - t, .82) + .28) * (.85 + r() * .3), m = 5 + Math.round((1 - t) * 3);
    for (let i = 0; i < m; i++) {
      const a = (i + r() * .7) / m * 6.283 + k * 1.1, L = len * (.75 + r() * .4), d = V(Math.cos(a), 0, Math.sin(a)), s = V(-d.z, 0, d.x), droop = .32 + .28 * (1 - t) + r() * .12, w = L * .36 + .1, yy = y + (r() - .5) * .3, o = [];
      for (let j = 0; j <= 2; j++) { const q = j / 2, c = d.clone().multiplyScalar(L * q); c.y = yy + L * (.1 * q - droop * q * q) + (q > .9 ? .05 : 0); for (const e of [-1, 0, 1]) { const p = c.clone().addScaledVector(s, e * w); p.y -= Math.abs(e) * w * .42; const n = d.clone().multiplyScalar(.75).add(V(0, .62, 0)).addScaledVector(s, e * .4).normalize(); o.push(l.v(p, n, e * .5 + .5, q * .98 + .01)); } }
      for (let j = 0; j < 2; j++) for (let e = 0; e < 2; e++) { const q = j * 3 + e; l.i.push(o[q], o[q + 1], o[q + 3], o[q + 1], o[q + 4], o[q + 3]); }
    }
    y += .27 + .30 * (1 - t) * (.8 + r() * .4);
  }
  return [b.build(), l.build()];
}
function broad(seed, o) {
  const r = rng(seed), b = new Geo(), l = new Geo(), tips = [];
  const grow = (p, d, L, R, dep) => {
    const seg = dep === 0 ? 4 : 3; let q = p.clone(), dir = d.clone();
    for (let i = 0; i < seg; i++) {
      dir.add(V((r() - .5) * o.wob, (dep ? .10 : .02) + o.up * .1, (r() - .5) * o.wob)).normalize(); const n = q.clone().addScaledVector(dir, L / seg), r0 = R * (1 - i / seg * .5), r1 = R * (1 - (i + 1) / seg * .5);
      tube(b, q, n, r0 * (dep === 0 && i === 0 ? 1.35 : 1), r1, dep === 0 ? 9 : dep === 1 ? 6 : 4, i * L / seg * .5, (i + 1) * L / seg * .5);
      if (dep > 0 && (dep >= o.depth - 1 || i > 0)) tips.push([n.clone(), dep]); q = n;
      if (dep < o.depth && (dep > 0 || i >= o.from)) { const m = dep === 0 ? o.n0 : 2; for (let k = 0; k < m; k++) { const a = r() * 6.283, sp = o.spread * (.75 + r() * .5), s = Math.abs(dir.y) > .9 ? V(1, 0, 0) : UP, e1 = s.clone().cross(dir).normalize(), e2 = dir.clone().cross(e1), nd = dir.clone().multiplyScalar(Math.cos(sp)).addScaledVector(e1, Math.sin(sp) * Math.cos(a)).addScaledVector(e2, Math.sin(sp) * Math.sin(a)); grow(q, nd, L * o.ratio * (.75 + r() * .5) * (dep === 0 ? 1 - i * .11 : 1), r1 * .62, dep + 1); } }
    }
  };
  grow(V(0, -.3, 0), V(0, 1, 0), o.H, o.R, 0);
  const c = V(0, 0, 0); tips.forEach(t => c.add(t[0])); c.divideScalar(tips.length || 1); c.y -= o.leaf;
  const pick = tips.length > o.cards ? tips.sort(() => r() - .5).slice(0, o.cards) : tips;
  for (const [p] of pick) for (let k = 0; k < (o.per || 1); k++) {
    const a = r() * 6.283, tl = (r() - .5) * 1.7, s = o.leaf * (.7 + r() * .6), x = V(Math.cos(a), 0, Math.sin(a)), y = V(-Math.sin(a) * Math.sin(tl), Math.cos(tl), Math.cos(a) * Math.sin(tl)), q = p.clone().add(V((r() - .5) * s * 1.5, (r() - .5) * s * 1.1, (r() - .5) * s * 1.5)), n0 = q.clone().sub(c).normalize();
    const id = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([e, f]) => { const w = q.clone().addScaledVector(x, e * s * .5).addScaledVector(y, f * s * .5); return l.v(w, w.clone().sub(c).normalize().lerp(n0, .4).add(V(0, .25, 0)).normalize(), e * .5 + .5, f * .5 + .5); });
    l.i.push(id[0], id[1], id[2], id[2], id[1], id[3]);
  }
  return [b.build(), l.build()];
}
function palm(seed) {
  const r = rng(seed), b = new Geo(), l = new Geo(), H = 8.2; let prev = V(0, -.3, 0); const lean = V(.9, 0, .35);
  for (let i = 1; i <= 9; i++) { const t = i / 9, p = V(lean.x * t * t, H * t, lean.z * t * t); tube(b, prev, p, .19 * (1 - (t - .11) * .35) + (i === 1 ? .08 : 0), .165 * (1 - t * .35), 10, (i - 1) * 1.1, i * 1.1); prev = p; }
  for (let k = 0; k < 34; k++) {
    const a = k * 2.4 + r() * .3, up = k < 10 ? 1.1 : k < 24 ? .62 : .05, L = (2.5 + r() * .8) * (k < 10 ? .85 : 1), d = V(Math.cos(a), 0, Math.sin(a)), s = V(-d.z, 0, d.x), w = .42, o = [];
    for (let j = 0; j <= 5; j++) { const q = j / 5, c = prev.clone().addScaledVector(d, L * q * (1 - .12 * q)); c.y += L * (up * q - (.55 + up * .75) * q * q) * .8; const ww = w * Math.sin(Math.min(1, q * 1.5 + .22) * 2.2) * (1 - q * .45); for (const e of [-1, 0, 1]) { const p = c.clone().addScaledVector(s, e * ww); p.y -= Math.abs(e) * ww * .55; o.push(l.v(p, V(d.x * .3, .85, d.z * .3).addScaledVector(s, e * .5).normalize(), e * .5 + .5, q * .96 + .02)); } }
    for (let j = 0; j < 5; j++) for (let e = 0; e < 2; e++) { const q = j * 3 + e; l.i.push(o[q], o[q + 1], o[q + 3], o[q + 1], o[q + 4], o[q + 3]); }
  }
  return [b.build(), l.build()];
}
const ND = v => v < 2 || v === 5; // iğne/tüy dokulu türler
function rockGeo(seed) {
  const g = new THREE.IcosahedronGeometry(1, 4); g.deleteAttribute('uv'); g.deleteAttribute('normal'); const m = mergeVerts(g), p = m.attributes.position, v = V();
  const r = rng(seed), pl = []; for (let i = 0; i < 11; i++) pl.push([V(r() - .5, r() - .42, r() - .5).normalize(), .78 + r() * .16]);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); let k = 1; for (const [n, d] of pl) { const q = v.dot(n); if (q > d) k = Math.min(k, d / q); } k *= 1 + .07 * noise(v.x * 2.4 + seed, v.y * 2.4 + v.z * 1.7) + .03 * noise(v.x * 7 + v.z * 4, v.y * 7 + seed); p.setXYZ(i, v.x * k, v.y * k, v.z * k); }
  m.computeVertexNormals(); return m;
}
function mergeVerts(g) { const p = g.attributes.position, map = new Map(), P = [], I = []; for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 1e4)).join(); if (!map.has(k)) { map.set(k, P.length / 3); P.push(p.getX(i), p.getY(i), p.getZ(i)); } I.push(map.get(k)); } const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); o.setIndex(I); return o; }

const SNOWY = /* glsl */`{ float wy=normalize((vec4(normal,0.)*viewMatrix).xyz).y; SNOWN float sn=uSnow*smoothstep(.18,.62,wy+(fract(sin(dot(floor(vWPos.xz*9.),vec2(12.9,78.2)))*437.5)-.5)*.14); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.90,.95),sn*SNOWK); }`;
const NEAR = 85, CAP = 520, AW = 256, AH = 512, NV = 6, FR = [[4.2, 16], [4.2, 16], [6.4, 13], [4.4, 14.5], [1.9, 2.9], [4.2, 10.6]];

export class Flora {
  constructor(world, renderer, scene, tex) {
    this.world = world; this.renderer = renderer; this.last = V(1e9, 0, 0);
    const oak = { H: 5.6, R: .2, wob: .22, up: .3, depth: 3, from: 1, n0: 3, spread: .95, ratio: .60, leaf: 1.3, cards: 330, per: 3 }, birch = { H: 10.5, R: .13, wob: .10, up: .4, depth: 2, from: 1, n0: 4, spread: .85, ratio: .30, leaf: 1.15, cards: 260, per: 2 }, bush = { H: .7, R: .035, wob: .5, up: .2, depth: 2, from: 0, n0: 4, spread: .95, ratio: .95, leaf: .62, cards: 120 };
    const geos = [spruce(1), spruce(22), broad(3, oak), broad(12, birch), broad(5, bush), palm(9)];
    const nt = needleTexture(), lt = leafTexture(), bk = [barkTexture(false), barkTexture(true)]; this.nt = nt; this.lt = lt;
    const sway = (sh, k) => { sh.vertexShader = 'uniform float uTime,uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `vec3 transformed=position; { vec3 o=instanceMatrix[3].xyz; float a=uTime*1.1+o.x*.13+o.z*.17; float k=position.y*position.y*.0011*uWind; transformed.x+=(sin(a)+.4*sin(a*2.7))*k; transformed.z+=cos(a*.8)*k*.7; ${k ? 'transformed+=normal*sin(uTime*4.3+position.x*3.+position.z*2.7+o.x)*.022*uWind;' : ''} }`); };
    const leafMat = map => bind(new THREE.MeshStandardMaterial({ map, alphaTest: .42, side: THREE.DoubleSide, roughness: .75 }), sh => {
      withFog(sh); sway(sh, true);
      sh.fragmentShader = 'uniform float uSnow;\n' + sh.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;')
        .replace('#include <normal_fragment_maps>', SNOWY.replace('SNOWN', 'wy=gl_FrontFacing||true?wy:wy;').replace('SNOWK', '.9'))
        .replace('#include <aomap_fragment>', 'float tl=pow(max(dot(normalize(vWPos-uCam),uSun),0.),3.); reflectedLight.directDiffuse*=1.+tl*1.6; reflectedLight.directDiffuse+=diffuseColor.rgb*uSunCol*tl*.10; reflectedLight.directSpecular*=.3; reflectedLight.indirectSpecular*=.25;');
    });
    const barkMat = map => bind(new THREE.MeshStandardMaterial({ map, roughness: .95 }), sh => { withFog(sh); sway(sh, false); sh.fragmentShader = 'uniform float uSnow;\n' + sh.fragmentShader.replace('#include <normal_fragment_maps>', SNOWY.replace('SNOWN', 'wy=wy*1.2-.05;').replace('SNOWK', '1.')); });
    const bm = [barkMat(bk[0]), barkMat(bk[1])], lm = [leafMat(nt), leafMat(lt)]; this.lm = lm;
    this.sets = geos.map(([b, l], v) => {
      const B = new THREE.InstancedMesh(b, bm[v === 3 ? 1 : 0], CAP), F = new THREE.InstancedMesh(l, lm[ND(v) ? 0 : 1], CAP);
      F.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3); for (const m of [B, F]) { m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; m.count = 0; scene.add(m); } return { B, F, geo: [b, l] };
    });
    // --- görüntü atlası
    this.atlas = new THREE.WebGLRenderTarget(AW * NV, AH, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.atlas.texture.anisotropy = 4;
    const bake = (map, leaf) => new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { m: { value: map } }, vertexShader: 'varying vec2 vUv;varying vec3 vN;varying float vY;void main(){vUv=uv;vN=normal;vY=length(position.xz);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `uniform sampler2D m;varying vec2 vUv;varying vec3 vN;varying float vY;void main(){vec4 c=texture2D(m,vUv);${leaf ? 'if(c.a<.42)discard;' : ''}float l=sqrt(dot(c.rgb,vec3(.33)));float sh=clamp(.62+.38*vN.y+.1*vN.z,.3,1.1)*${leaf ? 'mix(.6,1.05,smoothstep(0.,2.5,vY))' : '1.'};gl_FragColor=vec4(${leaf ? 'l*sh,0.' : '0.,l*sh'},smoothstep(.1,.7,vN.y),1.);}` });
    this.bk = [bake(bk[0], false), bake(bk[1], false), bake(nt, true), bake(lt, true)];
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
    const M = 26000; this.iP = new THREE.InstancedBufferAttribute(new Float32Array(M * 4), 4); this.iC = new THREE.InstancedBufferAttribute(new Float32Array(M * 4), 4); g.setAttribute('iP', this.iP); g.setAttribute('iC', this.iC);
    const mat = bind(new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide }), sh => {
      sh.uniforms.tAt = { value: this.atlas.texture }; sh.uniforms.uFR = { value: FR.map(f => new THREE.Vector2(...f)) };
      sh.vertexShader = `attribute vec4 iP,iC; varying vec3 vWPos,vTint; varying vec2 vA; varying vec4 vBB; uniform vec3 uCam; uniform vec2 uFR[${NV}];\n` + sh.vertexShader.replace('#include <begin_vertex>', /* glsl */`
        float v=floor(iC.w); vec2 fr=uFR[int(v)]*iP.w; vec3 d=uCam-iP.xyz; d.y=0.; d=normalize(d); vec3 rt=vec3(d.z,0.,-d.x); float fl=fract(iP.x*7.31)>.5?1.:-1.;
        vec3 transformed=iP.xyz+rt*position.x*fr.x*.5*2.*.5+vec3(0.,position.y*fr.y,0.); transformed=iP.xyz+rt*position.x*fr.x+vec3(0.,position.y*fr.y-.0,0.); vWPos=transformed; vTint=iC.rgb; vA=vec2((v+clamp(uv.x*fl*(1.)+(fl<0.?1.:0.),.01,.99))/${NV}.,uv.y); vBB=vec4(rt*position.x*.75+d*.55,position.y);`);
      sh.fragmentShader = 'varying vec3 vWPos,vTint; varying vec2 vA; varying vec4 vBB; uniform sampler2D tAt; uniform float uSnow;\n' + sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FOG_PARS)
        .replace('#include <map_fragment>', 'vec4 q=texture2D(tAt,vA); if(q.a<.38)discard; q.rgb/=max(q.a,.3); vec3 col=vTint*q.r*q.r*1.25+vec3(.42,.36,.30)*q.g*q.g; col=mix(col,vec3(.86,.9,.95),uSnow*q.b*.85); diffuseColor.rgb=col;')
        .replace('#include <normal_fragment_begin>', 'vec3 nw=normalize(vBB.xyz+vec3(0.,.15+vBB.w*.35,0.)); vec3 normal=normalize((viewMatrix*vec4(nw,0.)).xyz); vec3 nonPerturbedNormal=normal;')
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=mix(.55,1.,vBB.w); reflectedLight.directDiffuse*=mix(.6,1.,vBB.w); reflectedLight.directSpecular*=0.; reflectedLight.indirectSpecular*=.1;')
        .replace('#include <opaque_fragment>', 'outgoingLight=airFog(outgoingLight,vWPos);\n#include <opaque_fragment>');
    });
    this.imp = new THREE.Mesh(g, mat); this.imp.frustumCulled = false; scene.add(this.imp); this.impN = 0;
    // --- kayalar
    const rm = bind(new THREE.MeshStandardMaterial({ roughness: .9 }), sh => { withFog(sh); sh.fragmentShader = 'uniform float uSnow,uWet; uniform mediump sampler2DArray tA,tB;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\nvec3 an=pow(abs(normalize((vec4(normalize(vNormal),0.)*viewMatrix).xyz)),vec3(4.));an/=an.x+an.y+an.z;vec3 q=vWPos/2.7;vec4 a=texture(tA,vec3(q.zy,2.))*an.x+texture(tA,vec3(q.xz,2.))*an.y+texture(tA,vec3(q.xy,2.))*an.z;vec4 b=texture(tB,vec3(q.zy,2.))*an.x+texture(tB,vec3(q.xz,2.))*an.y+texture(tB,vec3(q.xy,2.))*an.z;diffuseColor.rgb*=a.rgb*1.05*(1.-.35*uWet);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(b.z,.45,uWet*.7);')
      .replace('#include <normal_fragment_maps>', 'normal=normalize(normal+(viewMatrix*vec4((b.x*2.-1.)*(1.-an.x)*.9,0.,(b.y*2.-1.)*(1.-an.z)*.9,0.)).xyz);' + SNOWY.replace('SNOWN', '').replace('SNOWK', '1.'))
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=b.w;'); });
    const col = new THREE.Color();
    this.rockSets = [0, 1, 2].map(i => { const a = [], m = new THREE.InstancedMesh(rockGeo(i * 13 + 5), rm, 2200); m.setColorAt(0, col); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.count = 0; scene.add(m); return { m, a }; }); this.col = col; void tex; this.populate();
  }
  // Harita değişince ağaç ve kayaları yeniden dağıt
  populate() { const X = new THREE.Matrix4(), q = new THREE.Quaternion(); this.rockSets.forEach((s, i) => { s.a = this.world.rocks.filter(r => r.v === i).slice(0, 2200); for (const r of s.a) r.mat = X.clone().compose(V(r.x, r.y, r.z), q.setFromAxisAngle(UP, r.rot), V(r.rx, r.ry, r.rz)); }); this.last.set(1e9, 0, 0); }
  tint(t, o, k) {
    const S = this.season, d = t.tint; let c;
    if (ND(t.v)) { c = [.92, .96, .80]; const s = .8 + d * .5; o[k] = c[0] * s; o[k + 1] = c[1] * s; o[k + 2] = c[2] * s; return; }
    const n = S.foliage.length; let i = Math.floor(d * n * .999); if (S.id === 'ilkbahar' && i === 3 && t.v === 3) i = 1; c = S.foliage[i]; const s = (.85 + ((d * 57.3) % 1) * .4) * 1.55; o[k] = c[0] * s; o[k + 1] = c[1] * s; o[k + 2] = c[2] * s;
  }
  setSeason(s) {
    this.season = s; const r = this.renderer, sc = new THREE.Scene(), old = r.getRenderTarget(), cc = r.getClearColor(new THREE.Color()).clone(), ca = r.getClearAlpha(); r.setClearColor(0, 0); this.sets.forEach((q, v) => { q.F.visible = ND(v) || s.leafOn > 0; });
    const cam = new THREE.OrthographicCamera(); const ac = r.autoClear; r.autoClear = false; r.setRenderTarget(this.atlas); this.atlas.scissorTest = false; r.clear();
    for (let v = 0; v < NV; v++) {
      const [w, h] = FR[v]; Object.assign(cam, { left: -w, right: w, bottom: 0, top: h, near: -50, far: 50 }); cam.updateProjectionMatrix(); sc.clear(); sc.add(new THREE.Mesh(this.sets[v].geo[0], this.bk[v === 3 ? 1 : 0])); if (ND(v) || s.leafOn) sc.add(new THREE.Mesh(this.sets[v].geo[1], this.bk[ND(v) ? 2 : 3]));
      this.atlas.viewport.set(v * AW, 0, AW, AH); this.atlas.scissor.set(v * AW, 0, AW, AH); this.atlas.scissorTest = true; r.setRenderTarget(this.atlas); r.render(sc, cam);
    }
    this.atlas.scissorTest = false; this.atlas.viewport.set(0, 0, AW * NV, AH); r.setRenderTarget(old); r.setClearColor(cc, ca); r.autoClear = ac;
    this.last.set(1e9, 0, 0);
  }
  update(cam) {
    const p = cam.position; if (p.distanceToSquared(this.last) < 25) return; this.last.copy(p);
    const cnt = [0, 0, 0, 0, 0, 0], A = this.iP.array, C = this.iC.array, m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = V(), o = V(), tmp = [0, 0, 0]; let n = 0;
    for (const t of this.world.trees) {
      const dx = t.x - p.x, dz = t.z - p.z, d = dx * dx + dz * dz, lim = t.v === 4 ? NEAR * .6 : NEAR;
      if (d < lim * lim && cnt[t.v] < CAP) { const k = cnt[t.v]++, S = this.sets[t.v]; m.compose(o.set(t.x, t.y, t.z), q.setFromAxisAngle(UP, t.rot), s.setScalar(t.s)); S.B.setMatrixAt(k, m); S.F.setMatrixAt(k, m); this.tint(t, S.F.instanceColor.array, k * 3); }
      else if ((t.v !== 4 || d < 250 * 250) && n < 26000) { A[n * 4] = t.x; A[n * 4 + 1] = t.y; A[n * 4 + 2] = t.z; A[n * 4 + 3] = t.s; this.tint(t, tmp, 0); const n5 = ND(t.v), g = n5 ? .52 : 1; C[n * 4] = tmp[0] * (n5 ? .42 : 1) * g; C[n * 4 + 1] = tmp[1] * (n5 ? .72 : 1) * g; C[n * 4 + 2] = tmp[2] * (n5 ? .42 : 1) * g; C[n * 4 + 3] = t.v + .5; n++; }
    }
    this.sets.forEach((S, v) => { S.B.count = S.F.count = cnt[v]; S.B.instanceMatrix.needsUpdate = S.F.instanceMatrix.needsUpdate = S.F.instanceColor.needsUpdate = true; });
    // kayalar yalnızca ekranda seçilebilecek kadar yakınsa çizilir
    for (const { m, a } of this.rockSets) { let k = 0; for (const r of a) { const d = Math.hypot(r.x - p.x, r.z - p.z); if (d < 14 + r.rx * 170) { m.setMatrixAt(k, r.mat); m.setColorAt(k++, this.season.desert ? this.col.setRGB(1.5 + r.tint * .4, .92 + r.tint * .25, .56 + r.tint * .15) : this.col.setScalar(.8 + r.tint * .4)); } } m.count = k; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; }
    this.imp.geometry.instanceCount = n; this.iP.needsUpdate = this.iC.needsUpdate = true;
  }
}
