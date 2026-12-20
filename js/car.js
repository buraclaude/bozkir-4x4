// SUV modeli. Gövde işaretli uzaklık alanından (SDF) örülür; cam, conta, kapı aralığı ve plastik kaplama
// parça gölgelendiricide analitik çizilir, bu yüzden kenarlar her mesafede keskindir.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U, bind, withFog } from './terrain.js';
import { clamp, lerp } from './util.js';

const poly = p => (x, y) => {
  let d = 1e9, s = 1; const n = p.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const ex = p[j][0] - p[i][0], ey = p[j][1] - p[i][1], wx = x - p[i][0], wy = y - p[i][1], t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1), bx = wx - ex * t, by = wy - ey * t; d = Math.min(d, bx * bx + by * by);
    const a = y >= p[i][1], b = y < p[j][1], c = ex * wy > ey * wx; if ((a && b && c) || (!a && !b && !c)) s = -s;
  }
  return s * Math.sqrt(d);
};
const iR = (a, b, r) => Math.min(-r, Math.max(a, b)) + Math.hypot(Math.max(r + a, 0), Math.max(r + b, 0));
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
const smax = (a, b, k) => -smin(-a, -b, k);
const rbox = (x, y, z, hx, hy, hz, r) => { const a = Math.abs(x) - hx + r, b = Math.abs(y) - hy + r, c = Math.abs(z) - hz + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - r; };
// Gövde kesitleri: arkadaki noktalar (z < -1) araç tipine göre dr kadar kayar
function bodySDF(V) {
  const R = p => p.map(([z, y]) => [z < -1 ? z + V.dr : z, y]), pk = V.id === 'pikap', ar = -1.45 + V.dr;
  const lowSide = poly(R([[2.28, .46], [2.31, .80], [2.28, 1.07], [2.16, 1.15], [1.05, 1.235], [.9, 1.265], [-2.27, 1.265], [-2.30, .60], [-2.2, .46]]));
  const lowFront = poly([[-1, .40], [.84, .40], [.925, .60], [.948, .80], [.962, 1.02], [.945, 1.15], [.88, 1.235], [-1, 1.262]]);
  const plan = poly(R([[2.30, -1], [2.30, .78], [2.12, .915], [1.55, .965], [-1.85, .965], [-2.24, .91], [-2.30, .84], [-2.30, -1]]));
  const cabSide = poly(pk ? [[1.06, 1.05], [1.06, 1.215], [.36, 1.80], [.08, 1.858], [-.86, 1.862], [-1.10, 1.815], [-1.21, 1.22], [-1.21, 1.05]] : R([[1.06, 1.05], [1.06, 1.215], [.36, 1.80], [.08, 1.858], [-1.2, 1.868], [-2.10, 1.825], [-2.26, 1.22], [-2.26, 1.05]]));
  const cabFront = poly([[-1, .95], [.94, .95], [.918, 1.235], [.775, 1.78], [.70, 1.835], [-1, 1.875]]);
  return (x, y, z) => {
    const ax = Math.abs(x); let d = iR(iR(lowSide(z, y), lowFront(ax, y), .05), plan(z, ax), .055);
    d = smin(d, iR(cabSide(z, y), cabFront(ax, y), .065), .02);
    d = smin(d, rbox(x, y - 1.185 - (1.6 - z) * .075, z - 1.62, .44, .045, .50, .04), .05);
    if (pk) d = smax(d, -rbox(x, y - 1.42, z + 2.04, .80, .60, .74, .05), .03);
    for (const za of [1.45, ar]) {
      const r = Math.hypot(z - za, y - .43); if (r > .75) continue;
      d = smax(d, -Math.max(r - .505, .50 - ax), .02);
      const ring = Math.max(Math.abs(r - .545) - .042, Math.abs(ax - .915) - .075, .36 - y); d = smin(d, ring, .02);
    }
    return d;
  };
}
// Yüzey ağı (surface nets) + SDF'ye izdüşüm
export function mesh(f, mn, mx, h) {
  const n = mn.map((a, i) => Math.ceil((mx[i] - a) / h) + 1), [nx, ny, nz] = n, D = new Float32Array(nx * ny * nz), B = 6, id = (i, j, k) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const c = f(mn[0] + (i + B / 2) * h, mn[1] + (j + B / 2) * h, mn[2] + (k + B / 2) * h), far = Math.abs(c) > B * h * 1.25;
    for (let c2 = k; c2 < Math.min(nz, k + B); c2++) for (let b = j; b < Math.min(ny, j + B); b++) for (let a = i; a < Math.min(nx, i + B); a++) D[id(a, b, c2)] = far ? c : f(mn[0] + a * h, mn[1] + b * h, mn[2] + c2 * h);
  }
  const vi = new Int32Array(nx * ny * nz).fill(-1), P = [], N = [], I = [], e = .004;
  const grad = (x, y, z) => { const g = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)], l = Math.hypot(...g) || 1; return g.map(v => v / l); };
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const c = []; let m = 0; for (let q = 0; q < 8; q++) { const v = D[id(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))]; c.push(v); if (v < 0) m++; } if (!m || m === 8) continue;
    let s = [0, 0, 0], t = 0; for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) { const u = c[a], w = c[a | b]; if ((u < 0) !== (w < 0)) { const r = u / (u - w), p = [a & 1, a >> 1 & 1, a >> 2]; p[b >> 1] += r; for (let q = 0; q < 3; q++) s[q] += p[q]; t++; } }
    let x = mn[0] + (i + s[0] / t) * h, y = mn[1] + (j + s[1] / t) * h, z = mn[2] + (k + s[2] / t) * h, g;
    for (let q = 0; q < 3; q++) { g = grad(x, y, z); const d = clamp(f(x, y, z), -h, h); x -= g[0] * d; y -= g[1] * d; z -= g[2] * d; } g = grad(x, y, z);
    vi[id(i, j, k)] = P.length / 3; P.push(x, y, z); N.push(...g);
  }
  const st = [1, nx, nx * ny];
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const o = id(i, j, k), a = D[o] < 0; for (let q = 0; q < 3; q++) if (a !== D[o + st[q]] < 0) { const u = st[(q + 1) % 3], v = st[(q + 2) % 3], A = vi[o], b = vi[o - u], c = vi[o - u - v], d = vi[o - v]; if (A < 0 || b < 0 || c < 0 || d < 0) continue; a ? I.push(A, b, c, A, c, d) : I.push(A, c, b, A, d, c); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); return g;
}

const f2 = v => v.toFixed(3), region = V => { const pk = V.id === 'pikap', ks = V.id === 'kisa', ar = f2(-1.45 + V.dr), dr = f2(V.dr); return /* glsl */`
float q4(vec2 p,vec2 a,vec2 b,vec2 c,vec2 d,float r){ // dışbükey dörtgen, yuvarlatılmış köşe (saat yönünde)
 #define EG(u,v) dot(p-u,normalize(vec2(-(v.y-u.y),v.x-u.x)))+r
 vec4 e=vec4(EG(a,b),EG(b,c),EG(c,d),EG(d,a)); float m=max(max(e.x,e.y),max(e.z,e.w)); vec2 s=max(vec2(max(e.x,e.z),max(e.y,e.w)),0.); return (m>0.?length(s):m)-r; }
float windowD(vec3 p,vec3 n){ float d=1.; vec2 s=vec2(p.z,p.y);
 if(abs(n.x)>.5&&p.y>1.2){ d=min(d,q4(s,vec2(-.285,1.29),vec2(-.285,1.725),vec2(.365,1.725),vec2(.86,1.29),.035)); ${ks ? 'd=min(d,q4(s,vec2(-1.54,1.29),vec2(-1.46,1.725),vec2(-.42,1.725),vec2(-.42,1.29),.035));' : pk ? 'd=min(d,q4(s,vec2(-1.09,1.29),vec2(-1.02,1.725),vec2(-.40,1.725),vec2(-.40,1.29),.035));' : 'd=min(d,q4(s,vec2(-1.20,1.29),vec2(-1.20,1.725),vec2(-.40,1.725),vec2(-.40,1.29),.035)); d=min(d,q4(s,vec2(-2.02,1.29),vec2(-1.95,1.725),vec2(-1.33,1.725),vec2(-1.33,1.29),.035));'} }
 else if(n.z>.25&&p.y>1.2){ vec2 q=vec2(abs(p.x),p.y); d=q4(vec2(p.x,p.y),vec2(-.805,1.285),vec2(-.69,1.765),vec2(.69,1.765),vec2(.805,1.285),.05); }
 else if(n.z<-.5&&p.y>1.2){ d=q4(vec2(p.x,p.y),vec2(-.76,1.31),vec2(-.655,1.70),vec2(.655,1.70),vec2(.76,1.31),.06); }
 return d; }
float ln(vec2 p,vec2 a,vec2 b){vec2 q=p-a,e=b-a;return length(q-e*clamp(dot(q,e)/dot(e,e),0.,1.));}
float seams(vec3 p,vec3 n){ float d=1.; vec2 s=vec2(p.z,p.y); float ra=length(s-vec2(${ar},.43));
 if(abs(n.x)>.5){ d=ln(s,vec2(.93,.56),vec2(.955,1.262)); d=min(d,ln(s,vec2(-.342,.56),vec2(-.342,1.765))); d=min(d,ln(s,vec2(-.342,1.765),vec2(.34,1.765))); d=min(d,ln(s,vec2(.34,1.765),vec2(.95,1.262)));
  ${ks ? 'd=min(d,ln(s,vec2(-.342,.56),vec2(.93,.56)));' : pk ? 'd=min(d,ln(s,vec2(-1.15,.56),vec2(.93,.56))); d=min(d,ln(s,vec2(-.342,1.765),vec2(-1.07,1.765))); d=min(d,ln(s,vec2(-1.07,1.765),vec2(-1.15,1.25))); d=min(d,ln(s,vec2(-1.15,1.25),vec2(-1.15,.56))); d=min(d,ln(s,vec2(-1.255,.5),vec2(-1.255,1.27))*.45);' : 'd=min(d,ln(s,vec2(-1.0,.56),vec2(.93,.56))); d=min(d,ln(s,vec2(-.342,1.765),vec2(-1.265,1.765))); d=min(d,ln(s,vec2(-1.265,1.765),vec2(-1.265,1.06))); if(s.x>-1.28&&s.x<-.95&&s.y<1.08)d=min(d,abs(ra-.625));'}
  d=min(d,ln(s,vec2(1.95,.80),vec2(2.4,.80))); float fl=q4(s-vec2(${f2(V.dr * .85)},0.),vec2(-1.86,1.02),vec2(-1.86,1.17),vec2(-1.70,1.17),vec2(-1.70,1.02),.02); if(p.x<0.)d=min(d,abs(fl)); }
 else if(n.y>.45&&p.z>1.0){ d=min(abs(abs(p.x)-.80),abs(p.z-1.075)); if(abs(p.x)>.80)d=abs(abs(p.x)-.80); }
 else if(n.z<-.5){ ${pk ? 'if(p.z<-2.5)d=abs(q4(vec2(p.x,p.y),vec2(-.79,.72),vec2(-.79,1.30),vec2(.79,1.30),vec2(.79,.72),.04));' : 'd=abs(q4(vec2(p.x,p.y),vec2(-.83,.72),vec2(-.70,1.775),vec2(.70,1.775),vec2(.83,.72),.04));'} }
 return d; }
float plastic(vec3 p,vec3 n){ float a=min(length(p.zy-vec2(1.45,.43)),length(p.zy-vec2(${ar},.43))); float k=step(a,.606); k=max(k,step(p.y,.60)); ${pk ? 'if(abs(p.x)<.79&&p.z<-1.25&&p.z>-2.79&&p.y<1.245)k=1.;' : ''} return k; }
float h3(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float dirtA(vec3 p,float k){ float a=min(length(p.zy-vec2(1.35,.45)),length(p.zy-vec2(${f2(-1.6 + V.dr)},.45))); float b=k*1.5-(p.y-.42)*1.0-max(0.,a-.62)*.35; float n=n3(p*5.)*.5+n3(p*17.)*.3+n3(p*60.)*.25; return smoothstep(.30,.62,b*.8+(n-.5)*1.1*step(.001,k)+b*.12)*step(.002,k); }`; };
let cur = null; // yapımı süren araç: { DU, RG, V }

const makeDU = () => ({ uCarInv: { value: new THREE.Matrix4() }, uOff: { value: new THREE.Vector3(0, .72, .05) }, uDirt: { value: 0 }, uMudC: U.uMud, uGW: { value: 0 }, uWipe: { value: 0 }, uWP: { value: 99 }, uDc: { value: 0 }, uDp: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uDn: { value: Array.from({ length: 8 }, () => new THREE.Vector3()) } });
// Ezikler: çarpma noktasının çevresini çarpma yönünde içeri iter
const DENT = /* glsl */`uniform vec4 uDp[8]; uniform vec3 uDn[8]; uniform float uDc; uniform vec3 uOff; varying float vDn;
vec3 dentD(vec3 p){vec3 o=vec3(0.);vDn=0.;int n=int(uDc);for(int i=0;i<n;i++){float k=smoothstep(.56,0.,length(p-uDp[i].xyz));k*=.86+.16*sin(p.x*9.+p.y*13.+float(i)*2.)*sin(p.z*11.-p.y*6.);float a=uDp[i].w*k;o+=uDn[i]*a;vDn+=a;}return o;}
`, DENTV = 'if(uDc>.5){vec3 bq=(uCarInv*modelMatrix*vec4(transformed,1.)).xyz+uOff;transformed+=inverse(mat3(uCarInv)*mat3(modelMatrix))*dentD(bq);}else vDn=0.;';
const trim = m => { m.userData.u = cur.DU; return bind(m, sh => { sh.vertexShader = 'uniform mat4 uCarInv;\n' + DENT + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + DENTV); sh.fragmentShader = 'varying float vDn;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance*=1.-smoothstep(.02,.05,vDn);'); }); };
// Camdaki damlalar: her damla manzarayı ters çevirir (üstü koyu, altı aydınlık); silecek süpürdüğü yeri temizler
const DROPS = /* glsl */`
float dr(vec2 q,float s,float f,out float oy){vec2 g=q*s,i=floor(g),c=fract(g)-.5;float h=h3(vec3(i,s*.37));vec2 o=c-(vec2(fract(h*17.3),fract(h*41.7))-.5)*.45;float R=(.14+.22*fract(h*91.))*step(h,f);oy=o.y/max(R,.01);return R<.01?0.:1.-smoothstep(R*.78,R,length(o*vec2(1.,.82)));}
vec4 wetGlass(vec3 p,vec3 n){ if(uGW<.01)return vec4(0.); vec2 q; float since=99.;
 if(n.z>.25){ q=vec2(p.x,dot(p-vec3(0.,1.262,1.02),vec3(0.,.641,-.767))); for(int i=0;i<2;i++){ vec2 r=q-vec2(i==0?.66:.02,0.); float L=length(r); if(L<.60&&L>.09){ float u=(atan(r.y,-r.x)-.05)/1.62; if(u>0.&&u<1.){ float ph=acos(1.-2.*u)/6.28318; since=min(since,min(fract(uWipe-ph),fract(uWipe+ph))*uWP); } } } }
 else q=abs(n.x)>.5?p.zy:p.xy;
 float f=uGW*clamp(since*.28,0.,1.),y1,y2,y3; float a=dr(q,30.,f*.75,y1),b=dr(q+3.1,72.,f*.9,y2); float col=floor(q.x*22.); float c=dr(vec2(q.x,q.y*.45+uTime*(.05+.10*h3(vec3(col,3.,1.)))),22.,f*.22,y3);
 float k=max(max(a,b*.75),c*.9),y=a>b*.75&&a>c*.9?y1:(b*.75>c*.9?y2:y3); vec3 L=uFogCol+uSunCol*.04; vec3 cc=mix(L*1.15,L*.22,smoothstep(-.55,.6,y)); cc=mix(cc,L*1.05,uSnow*.85); return vec4(cc,k*mix(.62,.85,uSnow)); }
`;
// Her parçaya çamur ve kar biriktiren ortak malzeme
function part(o, off = null) {
  const m = new THREE.MeshStandardMaterial(o); m.userData.u = cur.DU; m.userData.key = cur.V.id; const { RG } = cur;
  return bind(m, sh => {
    withFog(sh); sh.vertexShader = 'varying vec3 vO;\nuniform mat4 uCarInv;\n' + DENT + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=(uCarInv*modelMatrix*vec4(position,1.)).xyz+uOff;\n' + DENTV);
    sh.fragmentShader = 'varying vec3 vO; uniform float uDirt; uniform vec3 uMudC;\n' + RG + sh.fragmentShader.replace('#include <roughnessmap_fragment>', `float dk=dirtA(vO,uDirt)*${off ?? 1}.; diffuseColor.rgb=mix(diffuseColor.rgb,uMudC*1.25,dk*.9); float roughnessFactor=mix(roughness,.9,dk);`).replace('#include <metalnessmap_fragment>', 'float metalnessFactor=metalness*(1.-dk);');
  });
}
export const PAINTS = [['Kum beji', 0xa88f68], ['Orman yeşili', 0x27402c], ['Gece mavisi', 0x12263f], ['Kil kırmızısı', 0x7c1d14], ['Buz beyazı', 0xdfe3e4], ['Mat siyah', 0x17191b]];

const CACHE = {};
export class CarModel {
  constructor(scene, V, npc = false) {
    const DU = this.DU = makeDU(), RG = region(V); this.V = V; this.C = V.C; this.npc = npc; cur = this.cur = { DU, RG, V }; DU.uOff.value.set(0, V.C.cg, -V.C.bodyZ);
    this.root = new THREE.Group(); this.body = new THREE.Group(); this.body.position.set(0, -V.C.cg, V.C.bodyZ); this.root.add(this.body); scene.add(this.root); this.scene = scene;
    const M = this.M = {
      blk: part({ color: 0x16181a, roughness: .72 }), gloss: part({ color: 0x08090a, roughness: .18, metalness: .2 }), steel: part({ color: 0x9da2a6, roughness: .34, metalness: 1 }), alu: part({ color: 0xc9cdd0, roughness: .28, metalness: 1 }), frame: part({ color: 0x131416, roughness: .6, metalness: .4 }),
      rub: part({ color: 0x1b1b1c, roughness: .92 }), red: part({ color: 0xb01810, roughness: .4 }), rim: part({ color: 0x33373b, roughness: .32, metalness: .9 }), spring: part({ color: 0xc8a21a, roughness: .45, metalness: .3 }), seat: new THREE.MeshStandardMaterial({ color: 0x4a382b, roughness: .7 }), dash: new THREE.MeshStandardMaterial({ color: 0x3a3d40, roughness: .8 }),
      head: new THREE.MeshStandardMaterial({ color: 0xeef4ff, emissive: 0xdfeaff, emissiveIntensity: .4, roughness: .2 }), drl: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xeaf2ff, emissiveIntensity: 2.5 }), tail: new THREE.MeshStandardMaterial({ color: 0x6a0806, emissive: 0xff1408, emissiveIntensity: .6, roughness: .25 }), rev: new THREE.MeshStandardMaterial({ color: 0xdddddd, emissive: 0xffffff, emissiveIntensity: 0 }), amber: new THREE.MeshStandardMaterial({ color: 0xc46a10, emissive: 0xff8a10, emissiveIntensity: .25, roughness: .3 }), bar: new THREE.MeshStandardMaterial({ color: 0xe8eef4, emissive: 0xf4f8ff, emissiveIntensity: 0, roughness: .2 }),
      lens: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .03, transparent: true, opacity: .16, depthWrite: false })
    };
    for (const k of ['head', 'drl', 'tail', 'rev', 'amber', 'bar', 'lens']) trim(M[k]);
    this.paint = new THREE.MeshPhysicalMaterial({ color: PAINTS[0][1], roughness: .42, metalness: .35, clearcoat: 1, clearcoatRoughness: .045, side: THREE.DoubleSide }); this.paint.userData.u = DU; this.paint.userData.key = V.id;
    bind(this.paint, sh => {
      withFog(sh); sh.vertexShader = 'varying vec3 vO,vON;\n' + DENT + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position;vON=normal;transformed+=dentD(position);');
      sh.fragmentShader = 'varying float vDn; varying vec3 vO,vON; uniform float uDirt,uSnow; uniform vec3 uMudC;\n' + RG + sh.fragmentShader
        .replace('#include <map_fragment>', `vec3 oN=normalize(vON); float wd=windowD(vO,oN); if(wd<0.)discard; float fw=fwidth(vO.y)+fwidth(vO.z)*.5+fwidth(vO.x)*.5; float seal=1.-smoothstep(.020-fw,.020+fw,wd); float pl=plastic(vO,oN); float sd=seams(vO,oN); float gr=(1.-smoothstep(.0032,.0048+fw*.8,sd))*clamp(.006/max(fw,.001),.25,1.);
          if(abs(oN.x)>.5&&vO.y>1.262&&vO.y<1.765&&vO.z<.9&&vO.z>${f2(V.id === 'pikap' ? -1.1 : V.id === 'kisa' ? -.45 : -1.28)})seal=max(seal,1.-smoothstep(.06,.062+fw,min(abs(vO.z+.342),9.)));
          if(abs(vO.x)<.86&&length(vO.zy-vec2(vO.z>0.?1.45:${f2(-1.45 + V.dr)},.43))<.515)pl=1.; bool ins=!gl_FrontFacing;
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.018,.019,.021),max(pl,seal)); diffuseColor.rgb*=1.-gr*.93; float ck=(1.-max(pl,seal))*(1.-gr); float dk=dirtA(vO,uDirt)*(1.-seal*.5); diffuseColor.rgb=mix(diffuseColor.rgb,uMudC*1.25,dk*.93); ck*=1.-dk; if(ins){diffuseColor.rgb=vec3(.13,.125,.12);ck=0.;} float scr=smoothstep(.006,.05,vDn)*smoothstep(.42,.66,n3(vO*vec3(9.,55.,9.))); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.30,.29,.28),scr*.75*(1.-dk)); ck*=1.-scr;`)
        .replace('#include <normal_fragment_maps>', 'if(vDn>.003){vec3 fn=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));if(dot(fn,normal)<0.)fn=-fn;normal=normalize(mix(normal,fn,smoothstep(.003,.02,vDn)*.8));}')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(roughness,mix(.75,.28,seal*(1.-pl)),max(pl,seal)); roughnessFactor=mix(roughnessFactor,.92,max(dk,ins?1.:0.));')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=metalness*ck;')
        .replace('#include <clearcoat_normal_fragment_maps>', 'if(vDn>.003)clearcoatNormal=normal;')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat*=ck;')
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=mix(.45,1.,smoothstep(.35,.75,vO.y)); reflectedLight.indirectSpecular*=mix(.3,1.,smoothstep(.4,.8,vO.y))*(1.-gr); float und=smoothstep(.0,-.6,oN.y)*step(vO.y,.7); reflectedLight.indirectDiffuse*=1.-und*.7; if(ins){reflectedLight.directDiffuse*=.4;reflectedLight.indirectSpecular*=.3;}');
    });
  }
  async build(tick) {
    cur = this.cur; const npc = this.npc, { M, body, DU, V } = this, { RG } = cur, dr = V.dr, pk = V.id === 'pikap', ks = V.id === 'kisa', suv = V.id === 'suv', sdf = bodySDF(V), RZ = z => z < -1.42 ? z + dr : z;
    const add = (g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, p = body, cast = true) => { if (p === body) z = RZ(z); const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = cast; o.receiveShadow = true; p.add(o); return o; };
    const rb = (x, y, z, r = .02, s = 3) => new RoundedBoxGeometry(x, y, z, s, Math.min(r, x / 2.01, y / 2.01, z / 2.01)), cy = (a, b, h, n = 24, o = false) => new THREE.CylinderGeometry(a, b, h, n, 1, o), both = f => { f(1); f(-1); };
    const pipe = (pts, r, m, seg = 40, p = body) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(q => new THREE.Vector3(q[0], q[1], p === body ? RZ(q[2]) : q[2])), false, 'catmullrom', .15), seg, r, 10), m, 0, 0, 0, 0, 0, 0, p);
    const geo = CACHE[V.id] ||= [mesh(sdf, [-1.06, .34, -2.38 + dr], [1.06, 1.96, 2.4], .022), mesh(sdf, [-1.1, .3, -2.4 + dr], [1.1, 1.98, 2.42], .07), mesh((x, y, z) => sdf(x, y, z) + .014, [-1, 1.17, -2.32 + dr], [1, 1.92, 1.2], .03)];
    add(geo[0], this.paint, 0, 0, 0, 0, 0, 0, body, false); await tick();
    this.shadowMesh = add(geo[1], new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); // yalnızca gölge için
    const glassM = this.glass = bind(new THREE.MeshPhysicalMaterial({ color: 0x0b1012, roughness: .02, metalness: 0, transparent: true, opacity: .42, depthWrite: false, envMapIntensity: 1.2, specularIntensity: 1 }), sh => { withFog(sh); sh.vertexShader = 'varying vec3 vO,vON;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position;vON=normal;'); sh.fragmentShader = 'varying vec3 vO,vON;uniform float uDirt,uGW,uWipe,uWP,uTime,uSnow;uniform vec3 uMudC;\n' + sh.fragmentShader.replace('#include <map_fragment>', 'vec4 wg=wetGlass(vO,normalize(vON)); if(windowD(vO,normalize(vON))>.03)discard; float dk=dirtA(vO+vec3(0.,.1,0.),uDirt)*.75; float F=pow(1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),4.); diffuseColor.a=max(mix(diffuseColor.a*(vO.z<-.3&&abs(vON.x)>.4?1.6:1.),1.,F*.8),dk); diffuseColor.rgb=mix(diffuseColor.rgb,uMudC,dk);').replace('#include <opaque_fragment>', 'wg.a*=.42;outgoingLight=mix(outgoingLight,wg.rgb,wg.a);diffuseColor.a=max(diffuseColor.a,wg.a);\n#include <opaque_fragment>').replace('void main() {', RG + DROPS + 'void main() {'); }); glassM.userData.u = DU; glassM.userData.key = V.id;
    const inM = bind(new THREE.MeshBasicMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false }), sh => { sh.vertexShader = 'varying vec3 vO,vON;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position;vON=normal;'); sh.fragmentShader = 'varying vec3 vO,vON;uniform float uGW,uWipe,uWP,uTime,uSnow;uniform vec3 uFogCol,uSunCol;\n' + RG + DROPS + sh.fragmentShader.replace('#include <map_fragment>', 'if(windowD(vO,normalize(vON))>-.004)discard;vec4 wg=wetGlass(vO,normalize(vON));diffuseColor=wg;if(wg.a<.01)discard;'); }); inM.userData.u = DU; inM.userData.key = V.id;
    this.glassMesh = add(geo[2], glassM, 0, 0, 0, 0, 0, 0, body, false); this.glassMesh.renderOrder = 3; this.glassIn = new THREE.Mesh(this.glassMesh.geometry, inM); this.glassIn.renderOrder = 7; this.glassIn.visible = false; this.body.add(this.glassIn); await tick();
    // ---- ön yüz
    add(rb(1.56, .27, .05, .04), M.gloss, 0, .955, 2.292); for (let i = 0; i < 5; i++) add(rb(.92, .016, .03, .006), M.frame, 0, .862 + i * .046, 2.325); for (let i = -4; i <= 4; i++) add(rb(.012, .21, .02, .004), M.frame, i * .105, .955, 2.315);
    add(rb(1.0, .018, .028, .008), M.alu, 0, 1.083, 2.318); const plate = this.plate('BOZKIR', 512, 72, '#e9edef', null, 58, 18); add(new THREE.PlaneGeometry(.52, .073), plate, 0, .955, 2.343, 0, 0, 0, body, false);
    both(s => {
      add(cy(.122, .122, .05, 40), M.gloss, s * .635, .955, 2.315, Math.PI / 2); add(new THREE.TorusGeometry(.104, .0095, 10, 48), M.drl, s * .635, .955, 2.343, 0, 0, 0, body, false); add(new THREE.TorusGeometry(.12, .007, 8, 48), M.alu, s * .635, .955, 2.342);
      for (const [a, b] of [[-.038, .03], [.038, .03], [0, -.036]]) { add(new THREE.SphereGeometry(.031, 20, 12, 0, 6.283, 0, 1.3), M.head, s * .635 + a, .955 + b, 2.325, Math.PI / 2, 0, 0, body, false); add(cy(.035, .033, .014, 24, true), M.alu, s * .635 + a, .955 + b, 2.343, Math.PI / 2); }
      add(cy(.112, .112, .006, 40), M.lens, s * .635, .955, 2.354, Math.PI / 2, 0, 0, body, false); add(rb(.10, .042, .03, .012), M.amber, s * .80, 1.0, 2.262, 0, s * .5);
      add(cy(.048, .048, .03, 24), M.gloss, s * .70, .62, 2.418, Math.PI / 2); add(cy(.037, .037, .01, 24), M.head, s * .70, .62, 2.43, Math.PI / 2, 0, 0, body, false);
      pipe([[s * .40, .52, 2.38], [s * .40, .52, 2.49], [s * .40, .575, 2.50], [s * .40, .58, 2.40]], .014, M.red, 20); add(rb(.20, .25, .34, .05), M.blk, s * .885, .61, 2.22, 0, s * .28);
    });
    add(rb(1.74, .235, .25, .05), M.blk, 0, .62, 2.305); add(rb(1.1, .05, .20, .018), M.blk, 0, .755, 2.33); add(rb(.86, .025, .42, .01), M.alu, 0, .455, 2.22, .55); for (let i = -2; i < 3; i++) add(rb(.055, .004, .24, .001), M.frame, i * .14, .470, 2.235, .55);
    add(rb(.30, .085, .03, .015), M.steel, 0, .61, 2.435); add(cy(.013, .013, .24, 12), M.alu, 0, .61, 2.452, 0, 0, Math.PI / 2); pipe([[0, .61, 2.45], [0, .59, 2.49], [.01, .57, 2.46]], .013, M.red, 12); add(new THREE.PlaneGeometry(.42, .092), this.plate('34 DRT 04', 512, 112, '#111', '#f4f4f0', 84, 6, true), 0, .725, 2.448, 0, 0, 0, body, false);
    // ---- arka yüz
    add(rb(1.78, .22, .22, .05), M.blk, 0, .62, -2.30); both(s => { add(rb(.17, .24, .28, .05), M.blk, s * .88, .62, -2.21, 0, s * .12); add(rb(.10, .34, .05, .02), M.gloss, s * .83, 1.03, -2.285, 0, s * .16); add(rb(.066, .17, .05, .014), M.tail, s * .832, 1.09, -2.297, 0, s * .16, 0, body, false); add(rb(.066, .052, .05, .012), M.amber, s * .832, .965, -2.297, 0, s * .16); add(rb(.066, .05, .05, .012), M.rev, s * .832, .902, -2.297, 0, s * .16, 0, body, false); add(rb(.13, .022, .02, .006), M.tail, s * .55, .64, -2.412); });
    add(rb(.34, .02, .02, .006), M.tail, 0, pk ? 1.80 : 1.795, pk ? -1.16 : -2.135, 0, 0, 0, body, false); add(rb(1.34, .035, .22, .014), this.paint2 = part({ color: 0x111214, roughness: .35 }), 0, pk ? 1.855 : 1.845, pk ? -1.12 : -2.17, .08); add(new THREE.PlaneGeometry(.42, .092), this.plate('34 DRT 04', 512, 112, '#111', '#f4f4f0', 84, 6, true), 0, .64, -2.414, 0, Math.PI, 0, body, false); add(new THREE.PlaneGeometry(.34, .05), this.plate('4x4', 340, 50, '#e9edef', null, 46, 8), .56, 1.22, -2.287, 0, Math.PI, 0, body, false);
    add(rb(.12, .16, .07, .02), M.steel, 0, .50, -2.38); pipe([[.52, .50, -1.8], [.56, .47, -2.15], [.60, .45, -2.38]], .032, M.steel, 20); add(cy(.036, .036, .05, 20, true), M.alu, .605, .449, -2.40, Math.PI / 2 - .1);
    // ---- yanlar
    both(s => {
      add(rb(.13, .065, 1.72 - (dr > 0 ? dr + .02 : dr * .9), .03), M.blk, s * .985, .40, .02 + dr * .48); for (let i = ks ? 3 : 0; i < 9; i++) add(rb(.085, .008, .05, .003), M.frame, s * .99, .435, -.64 + i * .165); for (const z of [ks ? -.2 : -.6, .0, .65]) add(cy(.018, .018, .26, 10), M.frame, s * .86, .42, z, 0, 0, 1.45);
      for (const z of ks ? [-.20] : pk ? [-.20, -1.03] : [-.20, -1.13]) { add(rb(.028, .034, .19, .012), M.blk, s * .985, 1.135, z); add(rb(.02, .05, .12, .01), M.gloss, s * .957, 1.133, z); }
      pipe([[s * .90, 1.30, .74], [s * 1.0, 1.31, .75]], .022, M.blk, 8); const mir = add(rb(.11, .20, .235, .045, 4), M.blk, s * 1.075, 1.375, .735); add(new THREE.PlaneGeometry(.19, .155), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: .03 }), s * 1.075, 1.378, .6165, 0, Math.PI, 0, body, false).scale.x = .46; void mir;
      add(rb(.012, .26, .22, .004), M.rub, s * .93, .37, -1.985, .06); add(rb(.012, .20, .20, .004), M.rub, s * .93, .39, .905, .05);
      // tavan rayları
      if (suv) add(rb(.034, .03, 1.95, .012), M.blk, s * .70, 1.905, -.95); else add(rb(.034, .03, pk ? .9 : 1.3, .012), M.blk, s * .70, 1.905, pk ? -.45 : -.72); for (const z of suv ? [-.05, -.95, -1.85] : pk ? [-.08, -.82] : [-.15, -1.28]) add(rb(.04, .06, .09, .012), M.blk, s * .70, 1.875, z);
    });
    if (suv) { for (let i = 0; i < 9; i++) add(rb(1.42, .018, .045, .006), M.blk, 0, 1.93, -.12 - i * .215); both(s => pipe([[s * .70, 1.985, -.02], [s * .70, 1.985, -1.9]], .014, M.blk, 4)); pipe([[-.70, 1.985, -.02], [.70, 1.985, -.02]], .014, M.blk, 4); }
    if (!suv) for (const x of [-.44, .44]) add(rb(.035, .12, .05, .008), M.blk, x, 1.905, .07);
    add(rb(1.02, .062, .06, .016), M.gloss, 0, 1.965, .075); for (let i = 0; i < 16; i++) add(rb(.05, .04, .012, .008, 2), M.bar, -.47 + i * .0627, 1.965, .107, 0, 0, 0, body, false);
    if (suv) { add(rb(.60, .16, .78, .06, 4), M.blk, -.30, 2.02, -1.35); add(rb(.52, .015, .70, .006), M.frame, -.30, 2.103, -1.35); for (const z of [-1.1, -1.6]) add(rb(.61, .17, .03, .01), M.rub, -.30, 2.022, z); // tavan çantası
    const can = part({ color: 0x7d1f14, roughness: .55 }); for (const x of [.22, .46]) { add(rb(.17, .33, .42, .035, 4), can, x, 2.10, -1.55, 0, 0, 0); add(cy(.025, .025, .05, 14), M.blk, x, 2.28, -1.42); } }
    if (pk) { // kasa: takla demiri, yan raylar, yedek lastik
      for (const z of [-1.36]) pipe([[-.70, 1.24, z], [-.70, 1.72, z - .02], [-.60, 1.86, z - .03], [.60, 1.86, z - .03], [.70, 1.72, z - .02], [.70, 1.24, z]].map(q => [q[0], q[1], q[2] - 0]), .032, M.blk, 60);
      both(s => { const a = new THREE.Vector3(s * .68, 1.66, -1.38), b = new THREE.Vector3(s * .74, 1.27, -2.15), g = new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 2, .026, 10); const o = new THREE.Mesh(g, M.blk); o.castShadow = true; body.add(o); const q = new THREE.Mesh(rb(.07, .03, 1.5, .012), M.blk); q.position.set(s * .88, 1.275, -2.04); q.castShadow = true; body.add(q); });
    }
    if (pk) both(s => { const g = new THREE.CylinderGeometry(.535, .535, .34, 36, 1, false, 0, Math.PI); g.rotateZ(Math.PI / 2); g.rotateX(0); const o = new THREE.Mesh(g, M.blk); o.position.set(s * .66, .43, -2.0); o.castShadow = o.receiveShadow = true; body.add(o); });
    // görev yükü ve koruma demiri (gerektiğinde görünür)
    this.crate = new THREE.Group(); const wood = part({ color: 0x9a7144, roughness: .85 }), cg = this.crate, bx = (w, h, d, x, y, z, m = wood) => add(rb(w, h, d, .012), m, x, y, z, 0, 0, 0, cg); for (const x of [-.31, .31]) { bx(.56, .42, .56, x, .21, 0); for (const z of [-.29, .29]) for (const y of [.05, .37]) bx(.58, .07, .025, x, y, z, part({ color: 0x7d5a34, roughness: .9 })); bx(.60, .435, .035, x, .215, 0, M.red); }
    cg.position.set(0, pk ? .83 : suv ? 2.0 : 1.885, pk ? -1.9 : suv ? -.62 : -.75); if (ks) cg.scale.setScalar(.85); body.add(cg); cg.visible = false;
    this.guard = new THREE.Group(); body.add(this.guard); const gp = (a, k = .03) => pipe(a, k, M.blk, 60, this.guard); gp([[-.80, .66, 2.36], [-.80, .68, 2.52], [-.72, 1.02, 2.50], [-.60, 1.09, 2.49], [.60, 1.09, 2.49], [.72, 1.02, 2.50], [.80, .68, 2.52], [.80, .66, 2.36]], .034); both(s => gp([[s * .36, .66, 2.46], [s * .36, .70, 2.52], [s * .36, 1.09, 2.49]], .026)); gp([[-.78, .80, 2.51], [.78, .80, 2.51]], .02); this.guard.visible = false;
    // şnorkel ve anten
    pipe([[-.955, 1.12, 1.12], [-1.0, 1.18, 1.05], [-.975, 1.30, .94], [-.845, 1.74, .46], [-.835, 1.90, .40]], .035, M.blk, 40); add(rb(.10, .13, .12, .03), M.blk, -.835, 1.95, .415); pipe([[.80, 1.20, 1.15], [.80, 1.75, 1.10], [.80, 2.2, .98]], .0035, M.blk, 10);
    this.wipers = [.66, .02].map(x => { const g = new THREE.Group(), a = new THREE.Group(); g.position.set(x, 1.278, 1.034); g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, .641, -.767), new THREE.Vector3(0, .767, .641))); g.add(a); body.add(g); pipe([[0, 0, .012], [.16, .004, .03], [.34, 0, .022]], .006, M.blk, 10, a); add(rb(.50, .012, .018, .004), M.rub, .345, 0, .008, 0, 0, 0, a); add(cy(.016, .018, .03, 14), M.blk, 0, 0, .008, Math.PI / 2, 0, 0, a); return a; });
    this.cable = new THREE.Mesh(cy(.009, .009, 1, 8), M.steel); this.strap = new THREE.Mesh(new THREE.TorusGeometry(.23, .03, 8, 28), M.red); for (const o of [this.cable, this.strap]) { o.castShadow = true; o.visible = false; this.scene.add(o); }
    // ---- stepne
    this.wheelGeo(); const sp = new THREE.Group(); sp.position.set(.02, 1.09, -2.45 + dr); sp.rotation.y = Math.PI / 2; if (pk) { sp.position.set(.30, 1.28, -1.52); sp.rotation.set(-.28, Math.PI / 2, 0, 'YXZ'); sp.position.set(0, 1.23, -1.62); sp.rotation.set(0, Math.PI / 2, 0); } sp.scale.setScalar(pk ? .9 : .94); this.addWheel(sp); body.add(sp); if (!pk) add(cy(.06, .08, .14, 16), M.frame, .02, 1.09, -2.33, Math.PI / 2);
    // ---- alt takım
    both(s => { add(rb(.085, .13, 4.3 - dr, .015), M.frame, s * .42, .56, dr / 2); }); for (const z of [-1.9, -.9, .2, 1.0, 1.9]) add(rb(.8, .08, .10, .012), M.frame, 0, .55, z); add(rb(.42, .24, .85, .06), M.frame, 0, .58, .75); add(rb(.34, .20, .40, .06), M.steel, -.05, .50, -.1); if (!ks) add(rb(.55, .20, .75, .06), M.blk, .05, .52, -.95); this.shaftF = add(cy(.032, .032, 1, 12), M.steel); this.shaftR = add(cy(.036, .036, 1, 12), M.steel);
    // ---- iç mekân
    const D = M.dash, seat = (x, z, w) => { add(rb(w, .16, .52, .06, 4), M.seat, x, .86, z, -.08); add(rb(w, .66, .15, .065, 4), M.seat, x, 1.19, z - .29, -.20); for (const h of w > 1 ? [-.38, 0, .38] : [0]) { add(rb(.25, .17, .10, .045, 4), M.seat, x + h, 1.60, z - .395, -.15); } };
    seat(.38, .02, .50); seat(-.38, .02, .50); seat(0, pk ? -.70 : ks ? -.86 : -.93, 1.32); add(rb(1.66, .05, pk ? 2.1 : ks ? 2.6 : 3.0, .01), D, 0, .72, pk ? -.15 : ks ? -.4 : -.5); add(rb(1.64, .20, .34, .07, 4), D, 0, 1.145, .80); add(rb(1.60, .30, .22, .05), D, 0, .98, .80); add(rb(.24, .30, 1.0, .05), D, 0, .88, .22); add(rb(.46, .05, .22, .03), D, .38, 1.30, .70);
    this.scr = this.dashCanvas(); add(new THREE.PlaneGeometry(.30, .16), this.scr.mat, 0, 1.245, .628, -.12, Math.PI, 0, body, false); add(rb(.32, .18, .02, .01), M.gloss, 0, 1.245, .64, -.12); add(new THREE.PlaneGeometry(.34, .12), this.scr.mat2, .38, 1.215, .60, -.15, Math.PI, 0, body, false);
    this.steerW = new THREE.Group(); this.steerW.position.set(.38, 1.075, .45); this.steerW.rotation.x = -.42; body.add(this.steerW); const sw = this.swIn = new THREE.Group(); this.steerW.add(sw); add(new THREE.TorusGeometry(.185, .016, 12, 48), M.rub, 0, 0, 0, 0, 0, 0, sw); add(rb(.11, .10, .045, .03), M.rub, 0, 0, .01, 0, 0, 0, sw); for (const a of [0, Math.PI, -Math.PI / 2]) add(rb(.15, .028, .02, .008), M.alu, Math.cos(a) * .11, Math.sin(a) * .11, .005, 0, 0, a, sw); add(cy(.025, .03, .3, 12), D, .38, 1.08, .60, 1.15);
    add(rb(.28, .075, .04, .02), M.gloss, 0, 1.70, .36, .2); add(rb(1.5, .02, pk ? 1.15 : ks ? 1.6 : 2.1, .01), new THREE.MeshStandardMaterial({ color: 0x77736c, roughness: 1 }), 0, 1.80, pk ? -.5 : ks ? -.7 : -.95); await tick();
    // ---- tekerlekler, akslar, yaylar
    this.hubs = [0, 1, 2, 3].map(i => { const left = i % 2 === 0, h = new THREE.Group(), st = new THREE.Group(), spin = new THREE.Group(), w = new THREE.Group(); if (!left) w.rotation.y = Math.PI; this.addWheel(w); spin.add(w); st.add(spin); h.add(st); const sd = left ? 1 : -1; add(rb(.07, .20, .11, .03), M.red, sd * .02, .03, i < 2 ? -.145 : .145, 0, 0, 0, st); add(cy(.07, .09, .12, 16), M.frame, -sd * .08, 0, 0, 0, 0, Math.PI / 2, st); this.root.add(h); return { h, st, spin }; });
    this.axles = [0, 1].map(() => { const a = new THREE.Group(); add(cy(.042, .042, 1.44, 16), M.frame, 0, 0, 0, 0, 0, Math.PI / 2, a); add(new THREE.SphereGeometry(.15, 24, 16), M.frame, .10, 0, 0, 0, 0, 0, a).scale.set(.9, 1, 1.05); add(cy(.10, .10, .03, 20), M.steel, .10, 0, -.15, Math.PI / 2, 0, 0, a); this.root.add(a); return a; });
    const hx = []; for (let i = 0; i <= 150; i++) { const t = i / 150, a = t * 6.283 * 6.5; hx.push(new THREE.Vector3(Math.cos(a) * .062, t, Math.sin(a) * .062)); } const sg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hx), 170, .0085, 6);
    this.coils = [0, 1, 2, 3].map(() => { const c = add(sg, M.spring); this.root.add(c); return c; }); this.shocks = [0, 1, 2, 3].map(() => { const a = add(cy(.022, .022, 1, 12), M.steel), b = add(cy(.034, .034, .24, 12), M.red); this.root.add(a, b); return [a, b]; });
    // ---- farlar
    if (npc) { this.lamps = []; this.barL = { intensity: 0 }; this.merge(body); return; }
    this.lamps = [1, -1].map(s => { const l = new THREE.SpotLight(0xe8f0ff, 0, 95, .56, .65, 1.35); l.position.set(s * .6, .95, 2.4); l.target.position.set(s * .9, .1, 16); body.add(l, l.target); return l; }); this.barL = new THREE.SpotLight(0xf6f9ff, 0, 140, .75, .8, 1.25); this.barL.position.set(0, 1.97, .2); this.barL.target.position.set(0, .6, 20); body.add(this.barL, this.barL.target);
    this.contact = null; this.merge(body);
  }
  // Aynı malzemeli sabit parçaları tek ağda birleştir
  merge(g) {
    const by = new Map(); for (const o of [...g.children]) if (o.isMesh && !o.geometry.boundingBoxSkip && o !== this.shaftF && o !== this.shaftR && o !== this.glassMesh && o !== this.glassIn && o !== this.shadowMesh && o.material !== this.paint && !o.material.map) { const k = o.material.uuid + o.castShadow; if (!by.has(k)) by.set(k, []); by.get(k).push(o); }
    for (const a of by.values()) { if (a.length < 2) continue; const gs = a.map(o => { o.updateMatrix(); let q = o.geometry.clone().applyMatrix4(o.matrix); if (q.index) q = q.toNonIndexed(); for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k); return q; }); const m = new THREE.Mesh(mergeGeometries(gs), a[0].material); m.castShadow = a[0].castShadow; m.receiveShadow = true; a.forEach(o => g.remove(o)); g.add(m); }
  }
  plate(t, w, h, fg, bg, size, sp, tr) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); if (bg) { x.fillStyle = bg; x.fillRect(0, 0, w, h); x.strokeStyle = '#111'; x.lineWidth = 5; x.strokeRect(3, 3, w - 6, h - 6); } if (tr) { x.fillStyle = '#1b3f94'; x.fillRect(5, 5, 46, h - 10); x.fillStyle = '#fff'; x.font = '600 26px Arial'; x.textAlign = 'center'; x.fillText('TR', 28, h - 18); }
    x.fillStyle = fg; x.font = `700 ${size}px "Arial Narrow", Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.letterSpacing = sp + 'px'; x.fillText(t, w / 2 + (tr ? 24 : sp / 2), h / 2 + 3); const m = new THREE.CanvasTexture(c); m.colorSpace = THREE.SRGBColorSpace; m.anisotropy = 8; return trim(new THREE.MeshStandardMaterial({ map: m, transparent: !bg, alphaTest: bg ? 0 : .3, roughness: .4, metalness: bg ? 0 : .4 }));
  }
  dashCanvas() {
    const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return { x: c.getContext('2d'), t, m: new THREE.MeshBasicMaterial({ map: t, toneMapped: false, color: 0xbbbbbb }) }; }, a = mk(300, 160), b = mk(340, 120); return { a, b, mat: a.m, mat2: b.m };
  }
  wheelGeo() {
    const pr = [[.235, -.105], [.25, -.125], [.30, -.142], [.35, -.14], [.385, -.128], [.396, -.11], [.399, 0], [.396, .11], [.385, .128], [.35, .14], [.30, .142], [.25, .125], [.235, .105]].map(p => new THREE.Vector2(...p)), tire = [new THREE.LatheGeometry(pr, 72)]; const bx = (w, h, d, x, a, r, tw = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.rotateY(tw); g.translate(x, r, 0); g.rotateX(a); g.rotateZ(Math.PI / 2); return g; };
    const T = []; for (let i = 0; i < 34; i++) { const a = i / 34 * 6.283; for (const s of [-1, 1]) { T.push(bx(.062, .020, .048, s * .098, a + (s > 0 ? .09 : 0), .4015, 0), bx(.018, .052, .036, s * .132, a + (s > 0 ? .09 : 0), .372)); T.push(bx(.052, .018, .038, s * .034, a + (s > 0 ? .05 : .13), .4015, s * .45)); } }
    const L = []; for (let i = 0; i < 2; i++) { const g = new THREE.TorusGeometry(.318, .003, 6, 72); g.rotateX(Math.PI / 2); g.translate(0, i ? .143 : -.143, 0); L.push(g); }
    const ni = a => mergeGeometries(a.map(g => { const q = g.index ? g.toNonIndexed() : g; return q; })); this.gT = ni([...tire, ...T, ...L]); this.gT.rotateZ(-Math.PI / 2);
    const rim = [new THREE.LatheGeometry([[.236, -.11], [.222, -.10], [.215, -.06], [.205, 0], [.212, .07], [.222, .10], [.238, .112], [.245, .105]].map(p => new THREE.Vector2(...p)), 64)]; for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; for (const s of [-1, 1]) { const g = new RoundedBoxGeometry(.032, .028, .185, 2, .008); g.rotateX(.14); g.translate(s * .026, .060, .128); g.rotateY(s * .085); g.rotateY(a); rim.push(g); } } const hub = new THREE.CylinderGeometry(.052, .066, .05, 32); hub.translate(0, .066, 0); rim.push(hub); this.gR = ni(rim); this.gR.rotateZ(-Math.PI / 2);
    const al = []; for (let i = 0; i < 6; i++) { const g = new THREE.CylinderGeometry(.0085, .0085, .02, 6), a = (i + .5) / 6 * 6.283; g.translate(Math.cos(a) * .048, .092, Math.sin(a) * .048); al.push(g); } for (let i = 0; i < 24; i++) { const g = new THREE.CylinderGeometry(.005, .005, .008, 6), a = i / 24 * 6.283; g.translate(Math.cos(a) * .232, .113, Math.sin(a) * .232); al.push(g); } const cap = new THREE.CylinderGeometry(.027, .03, .02, 24); cap.translate(0, .098, 0); al.push(cap); const disc = new THREE.CylinderGeometry(.165, .165, .022, 48); disc.translate(0, -.02, 0); al.push(disc); this.gA = ni(al); this.gA.rotateZ(-Math.PI / 2);
  }
  addWheel(p) { for (const [g, m] of [[this.gT, this.M.rub], [this.gR, this.M.rim], [this.gA, this.M.steel]]) { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; p.add(o); } }
  setPaint(i) { this.paint.color.set(PAINTS[i][1]); const matte = i === 5; this.paint.clearcoat = matte ? .12 : 1; this.paint.roughness = matte ? .6 : .42; this.paint.metalness = i === 4 ? .05 : matte ? .1 : .35; }
  // Fiziği görüntüye aktar
  sync(v, q, p, o) {
    this.root.position.copy(p); this.root.quaternion.copy(q); this.root.updateMatrixWorld(true); const DU = this.DU; DU.uCarInv.value.copy(this.root.matrixWorld).invert(); if (!this.npc) { U.uCarInv.value.copy(DU.uCarInv.value); U.uCar.value.copy(p); }
    const a = new THREE.Vector3(), UPV = new THREE.Vector3(0, 1, 0);
    for (let ax = 0; ax < 2; ax++) {
      const L = v.wheels[ax * 2], R = v.wheels[ax * 2 + 1], yl = L.m[1] - L.vis, yr = R.m[1] - R.vis, roll = Math.atan2(yl - yr, this.C.track * 2), A = this.axles[ax]; A.position.set(0, (yl + yr) / 2, L.m[2]); A.rotation.z = roll;
      [L, R].forEach((w, s) => { const i = ax * 2 + s, H = this.hubs[i], y = s ? yr : yl; H.h.position.set(w.m[0], y, w.m[2]); H.h.rotation.z = roll; H.st.rotation.y = w.steer; H.spin.rotation.x = w.ang;
        const x = w.m[0] * .62, ya = y + .04, yt = .10, c = this.coils[i]; c.position.set(x, ya, w.m[2]); c.scale.y = Math.max(.08, yt - ya); const z2 = w.m[2] + (ax ? -.16 : .16), k = this.shocks[i], y2 = y - .02, y3 = .16, l = y3 - y2; k[0].position.set(x * 1.08, (y2 + y3) / 2, z2); k[0].scale.y = l; k[1].position.set(x * 1.08, y2 + .13, z2); });
      const s = ax ? this.shaftR : this.shaftF, z0 = ax ? -.25 - this.V.dr * .1 : .1, y0 = .50, z1 = L.m[2] - this.C.bodyZ + (ax ? .15 : -.15), y1 = (yl + yr) / 2 + this.C.cg; a.set(0, y1 - y0, z1 - z0); s.position.set(-.02, (y0 + y1) / 2, (z0 + z1) / 2); s.scale.y = a.length(); s.quaternion.setFromUnitVectors(UPV, a.normalize());
    }
    this.swIn.rotation.z = -v.steer * 9; const M = this.M, on = o.lights; M.head.emissiveIntensity = on ? 9 : .35; M.drl.emissiveIntensity = on ? 5 : 2.2; M.tail.emissiveIntensity = v.brake > .05 || v.hand > .5 ? 7 : on ? 1.7 : .25; M.rev.emissiveIntensity = v.gear < 0 ? 4 : 0; M.bar.emissiveIntensity = o.bar ? 12 : 0; const dk = o.dark ? 1 : .22; this.lamps.forEach((l, i) => l.intensity = on && v.lamp[i] ? 340 * dk : 0); this.barL.intensity = o.bar ? 800 * dk : 0;
    DU.uDirt.value = o.dirt;
    if (this.dv !== v.dentV) { this.dv = v.dentV; DU.uDc.value = v.dents.length; v.dents.forEach((d, i) => { DU.uDp.value[i].set(d.p[0], d.p[1] + this.C.cg, d.p[2] - this.C.bodyZ, d.a); DU.uDn.value[i].set(...d.n); }); }
    const w = v.winch; this.cable.visible = !!w; this.strap.visible = !!(w && w.tree); this.guard.visible = !!v.up.guard; this.crate.visible = v.cargo > 0; if (w) { const r = v.toWorld([0, -.11, this.C.front + .09]), A = new THREE.Vector3(p.x + r[0], p.y + r[1], p.z + r[2]), b = new THREE.Vector3(w.x, w.y, w.z), d = b.clone().sub(A), l = d.length(); this.cable.position.copy(A).addScaledVector(d, .5); this.cable.scale.y = l; this.cable.quaternion.setFromUnitVectors(UPV, d.normalize()); this.strap.position.copy(b); this.strap.rotation.x = Math.PI / 2; }
  }
  // Silecekler ve camın ıslanması; süpürme yönü değişince 1 döndürür
  show(on) { this.root.visible = on; if (!on) this.cable.visible = this.strap.visible = false; }
  dry(sev) { const DU = this.DU; DU.uGW.value = clamp(sev * 1.35, 0, 1); }
  weather(dt, sev, snow, running, inside) {
    const DU = this.DU;
    const on = running && sev > (snow ? .15 : .04), P = sev > .6 ? 1.05 : 1.5, o = this.wp || 0; this.wp = o + (on || o % 1 > .02 ? dt / P : 0); if (!on && o % 1 > .02 && this.wp % 1 < o % 1) this.wp = 0; const f = this.wp % 1; DU.uWipe.value = f; DU.uWP.value = on ? P : 99;
    DU.uGW.value += (clamp(sev * 1.35, 0, 1) - DU.uGW.value) * (1 - Math.exp(-dt / (sev > .03 ? 3 : 14))); const u = .5 - .5 * Math.cos(f * 6.28318); for (const a of this.wipers) a.rotation.z = Math.PI - .05 - u * 1.62; this.glassIn.visible = inside && DU.uGW.value > .01; return on && Math.floor(o * 2) !== Math.floor(this.wp * 2) ? 1 : 0;
  }
  drawDash(v, kmh) {
    const { a, b } = this.scr, x = b.x; x.fillStyle = '#05080a'; x.fillRect(0, 0, 340, 120); x.fillStyle = '#eef3f5'; x.textAlign = 'center'; x.font = '600 54px Arial'; x.fillText(Math.round(kmh), 170, 66); x.font = '16px Arial'; x.fillText('km/sa', 170, 90); x.lineWidth = 9; for (const [cx, t] of [[58, v.rpm / 6500], [282, Math.min(1, kmh / 200)]]) { x.strokeStyle = '#26323a'; x.beginPath(); x.arc(cx, 62, 40, 2.4, 7.0); x.stroke(); x.strokeStyle = '#e8622c'; x.beginPath(); x.arc(cx, 62, 40, 2.4, 2.4 + 4.6 * clamp(t, 0, 1)); x.stroke(); } x.fillStyle = '#eef3f5'; x.font = '600 24px Arial'; x.fillText(v.gear < 0 ? 'R' : v.gear, 58, 70); b.t.needsUpdate = true;
    const y = a.x, B = v.B, r = Math.asin(clamp(B[0][1], -1, 1)), pt = Math.asin(clamp(B[2][1], -1, 1)); y.fillStyle = '#081014'; y.fillRect(0, 0, 300, 160); for (const [cx, an, n] of [[78, r, 'Yalpa'], [222, pt, 'Eğim']]) { y.save(); y.translate(cx, 72); y.rotate(an); y.fillStyle = '#2d4552'; y.fillRect(-52, 0, 104, 34); y.strokeStyle = '#e8622c'; y.lineWidth = 3; y.beginPath(); y.moveTo(-52, 0); y.lineTo(52, 0); y.stroke(); y.restore(); y.fillStyle = '#dfe8ec'; y.font = '600 22px Arial'; y.textAlign = 'center'; y.fillText(Math.round(an * 57.3) + '°', cx, 50); y.font = '15px Arial'; y.fillText(n, cx, 146); } y.fillStyle = v.engT > 112 ? '#ff5a3a' : '#9fb0b8'; y.font = '14px Arial'; y.fillText(`${Math.round(v.engT)}°C  ·  ${v.fuel.toFixed(0)} L`, 150, 16); a.t.needsUpdate = true; void lerp;
  }
}
