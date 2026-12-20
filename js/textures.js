// Tüm dokular kodla üretilir: GPU'da gürültü pişirme + canvas ile çimen / yaprak çizimi.
import * as THREE from 'three';
import { rng } from './util.js';
export const L = { grass: 0, dirt: 1, rock: 2, gravel: 3, leaves: 4, snow: 5 };
const S = 1024;

const BAKE = /* glsl */`
precision highp float; varying vec2 vUv; uniform int uL;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec2 h2(vec2 p){return vec2(h1(p),h1(p+17.7));}
float gn(vec2 p,float P){vec2 i=floor(p),f=fract(p);vec2 u=f*f*f*(f*(f*6.-15.)+10.);
 #define G(o) (dot(normalize(h2(mod(i+o,P))-.5+1e-4),f-o))
 return mix(mix(G(vec2(0,0)),G(vec2(1,0)),u.x),mix(G(vec2(0,1)),G(vec2(1,1)),u.x),u.y)*1.4;}
float fb(vec2 u,float P,int o){float s=0.,a=.5;for(int i=0;i<8;i++){if(i>=o)break;s+=a*gn(u*P+float(i)*3.,P);P*=2.;a*=.5;}return s;}
vec4 vo(vec2 u,float P){vec2 p=u*P,i=floor(p),f=fract(p);float a=9.,b=9.;vec2 id=vec2(0);
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 o=vec2(x,y),c=mod(i+o,P);vec2 r=o+.15+.7*h2(c)-f;
  float an=h1(c+3.)*6.28;vec2 q=mat2(cos(an),sin(an),-sin(an),cos(an))*r;q.x*=.72+.6*h1(c+9.);float d=dot(q,q);
  if(d<a){b=a;a=d;id=c;}else if(d<b)b=d;}return vec4(sqrt(a),sqrt(b),h1(id+1.3),h1(id+7.1));}
vec4 dirt(vec2 u){float f=fb(u,5.,8),g=fb(u+.3,28.,5);vec3 c=mix(vec3(.36,.265,.185),vec3(.53,.415,.30),smoothstep(-.35,.4,f+g*.6));
 c*=.86+.3*fb(u,90.,3);float h=.42+f*.28+g*.22;
 for(int k=0;k<3;k++){float P=k==0?30.:k==1?58.:104.;vec4 v=vo(u+float(k)*.37,P);float m=step(v.z,k==2?.26:k==1?.16:.08)*smoothstep(.40,.30,v.x);
  vec3 s=mix(vec3(.36,.31,.255),vec3(.55,.49,.42),v.w)*(.85+.3*fb(u,60.,3));c=mix(c,s,m);h=mix(h,.55+.28*sqrt(max(0.,1.-v.x*v.x*6.)),m);}
 c*=.72+.5*h;return vec4(c,h);}
vec4 rock(vec2 u){vec2 w=u+.11*vec2(fb(u,4.,6),fb(u+.5,4.,6));float f=fb(w,4.,8),r=1.-abs(fb(w+.2,6.,7))*2.2;vec4 v=vo(w,5.),v2=vo(w+.1*fb(u,8.,3),13.);
 float cr=smoothstep(.0,.07,v.y-v.x),c2=smoothstep(0.,.05,v2.y-v2.x);float st=gn(vec2(w.x*3.,w.y*36.),36.);
 float h=clamp(.48+.5*f+.16*r+.10*(v.z-.5)+.05*st,0.,1.);float cm=smoothstep(.0,.35,fb(u+.33,5.,4)); cr=mix(1.,cr,cm); c2=mix(1.,c2,1.-cm); h*=mix(.80,1.,cr)*mix(.90,1.,c2);
 vec3 c=mix(vec3(.335,.325,.31),vec3(.60,.575,.54),h);c=mix(c,vec3(.47,.40,.32),smoothstep(.0,.5,fb(u+.7,5.,5))*.55);
 float li=smoothstep(.16,.32,fb(u+.1,9.,6));c=mix(c,vec3(.50,.52,.38),li*.45);c*=.78+.36*h+.18*fb(u,120.,3);return vec4(c*mix(.82,1.,cr),h);}
vec4 grav(vec2 u){vec4 b=dirt(u+.21);vec3 c=mix(b.rgb,vec3(.50,.43,.345),.5);float h=b.a*.45;
 for(int k=0;k<4;k++){float P=k==0?95.:k==1?58.:k==2?36.:19.;vec4 v=vo(u+float(k)*.23,P);float lim=k==3?.14:k==2?.34:.62;
  float m=step(v.z,lim)*smoothstep(.47,.40,v.x);vec3 s=mix(vec3(.36,.335,.31),vec3(.68,.63,.56),fract(v.w*7.));s=mix(s,vec3(.50,.38,.29),step(.7,v.w)*.6);
  s*=.85+.25*fb(u,70.,3);float hh=.34+.10*float(k)+.30*sqrt(max(0.,1.-v.x*v.x*5.));c=mix(c,s*(.55+.6*hh),m);h=mix(h,hh,m);}
 return vec4(c,h);}
vec4 snow(vec2 u){float f=fb(u,4.,6),g=fb(u+.4,40.,5);float h=.5+.45*f+.12*g;vec3 c=mix(vec3(.80,.845,.91),vec3(.955,.965,.98),smoothstep(.2,.75,h));c*=.975+.06*fb(u,200.,2);return vec4(c,h);}
void main(){vec4 c=uL==1?dirt(vUv):uL==2?rock(vUv):uL==3?grav(vUv):snow(vUv);gl_FragColor=clamp(c,0.,1.);}`;

function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; }
// Döşenebilir çizim: kenardan taşanı karşıya kopyalar
function tiled(ctx, x, y, r, fn) { for (const ox of [0, x < r ? S : x > S - r ? -S : 0]) for (const oy of [0, y < r ? S : y > S - r ? -S : 0]) { ctx.save(); ctx.translate(x + ox, y + oy); fn(ctx); ctx.restore(); if (oy === 0 && !(y < r || y > S - r)) break; } }

function grassLayer(base) {
  const r = rng(5), [ca, a] = canvas(S), [ch, h] = canvas(S);
  const im = a.createImageData(S, S); for (let i = 0; i < S * S; i++) { im.data[i * 4] = base[i * 4] * .62; im.data[i * 4 + 1] = base[i * 4 + 1] * .66; im.data[i * 4 + 2] = base[i * 4 + 2] * .5; im.data[i * 4 + 3] = 255; }
  a.putImageData(im, 0, 0); h.fillStyle = '#222'; h.fillRect(0, 0, S, S);
  a.lineCap = h.lineCap = 'round'; const n = 30000;
  for (let i = 0; i < n; i++) {
    const x = r() * S, y = r() * S, d = i / n, an = r() * 6.283, l = 14 + r() * 30, b = (r() - .5) * 20, w = 1 + r() * 2, q = r(), dry = r() < .16;
    const v = (70 + 105 * d) * (.75 + q * .45), col = dry ? `rgb(${v * 1.12 | 0},${v | 0},${v * .62 | 0})` : `rgb(${v * .74 | 0},${v | 0},${v * .42 | 0})`, g = 40 + 200 * d * (.7 + .3 * q) | 0;
    const dr = (c, s) => tiled(c, x, y, 50, k => { k.rotate(an); k.strokeStyle = s; k.lineWidth = w; k.beginPath(); k.moveTo(0, 0); k.quadraticCurveTo(l * .5, b, l, b * 1.5); k.stroke(); });
    dr(a, col); dr(h, `rgb(${g},${g},${g})`);
  }
  return merge(a, h);
}
function leafLayer(base) {
  const r = rng(9), [ca, a] = canvas(S), [ch, h] = canvas(S);
  const im = a.createImageData(S, S); for (let i = 0; i < S * S; i++) { for (let k = 0; k < 3; k++) im.data[i * 4 + k] = base[i * 4 + k] * .55; im.data[i * 4 + 3] = 255; }
  a.putImageData(im, 0, 0); h.fillStyle = '#1c1c1c'; h.fillRect(0, 0, S, S); const n = 2600;
  const cols = [[188, 92, 30], [206, 136, 42], [150, 62, 26], [122, 78, 40], [214, 164, 66], [104, 62, 36], [172, 112, 50]];
  for (let i = 0; i < n; i++) {
    const x = r() * S, y = r() * S, d = i / n, an = r() * 6.283, s = 13 + r() * 15, c = cols[r() * cols.length | 0], k = (.45 + .55 * d) * (.8 + r() * .3), g = 40 + 190 * d | 0, sq = .5 + r() * .4;
    const shape = q => { q.beginPath(); q.moveTo(-s, 0); q.bezierCurveTo(-s * .5, -s * sq, s * .4, -s * sq, s, 0); q.bezierCurveTo(s * .4, s * sq, -s * .5, s * sq, -s, 0); };
    tiled(a, x, y, 34, q => { q.rotate(an); q.shadowColor = 'rgba(0,0,0,.55)'; q.shadowBlur = 5; q.shadowOffsetY = 2; q.fillStyle = `rgb(${c[0] * k | 0},${c[1] * k | 0},${c[2] * k | 0})`; shape(q); q.fill(); q.shadowColor = 'transparent'; q.strokeStyle = 'rgba(40,20,8,.45)'; q.lineWidth = 1; q.beginPath(); q.moveTo(-s * 1.25, 0); q.lineTo(s * .9, 0); for (let j = -2; j < 3; j++) { q.moveTo(j * s * .28, 0); q.lineTo(j * s * .28 + s * .25, -s * sq * .5); q.moveTo(j * s * .28, 0); q.lineTo(j * s * .28 + s * .25, s * sq * .5); } q.stroke(); });
    tiled(h, x, y, 34, q => { q.rotate(an); const gr = q.createLinearGradient(0, -s * sq, 0, s * sq); gr.addColorStop(0, `rgb(${g},${g},${g})`); gr.addColorStop(.5, `rgb(${g * .7 | 0},${g * .7 | 0},${g * .7 | 0})`); gr.addColorStop(1, `rgb(${g},${g},${g})`); q.fillStyle = gr; shape(q); q.fill(); });
  }
  return merge(a, h);
}
function merge(a, h) { const A = a.getImageData(0, 0, S, S).data, H = h.getImageData(0, 0, S, S).data, o = new Uint8Array(S * S * 4); for (let i = 0; i < S * S * 4; i += 4) { o[i] = A[i]; o[i + 1] = A[i + 1]; o[i + 2] = A[i + 2]; o[i + 3] = H[i]; } return o; }

export async function makeGroundTextures(renderer, tick) {
  const rt = new THREE.WebGLRenderTarget(S, S, { depthBuffer: false }), sc = new THREE.Scene(), cam = new THREE.Camera();
  const m = new THREE.ShaderMaterial({ uniforms: { uL: { value: 0 } }, vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: BAKE, depthTest: false });
  sc.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m));
  const bake = l => { m.uniforms.uL.value = l; renderer.setRenderTarget(rt); renderer.render(sc, cam); const b = new Uint8Array(S * S * 4); renderer.readRenderTargetPixels(rt, 0, 0, S, S, b); renderer.setRenderTarget(null); return b; };
  const dirt = bake(1), layers = [null, dirt, bake(2), bake(3), null, bake(5)]; await tick();
  layers[0] = grassLayer(dirt); await tick(); layers[4] = leafLayer(dirt); await tick();
  const A = new Uint8Array(S * S * 4 * 6), B = new Uint8Array(S * S * 4 * 6), k = [2.2, 3.2, 5.5, 3.0, 2.4, 2.2], rough = [.95, .96, .86, .92, .8, .62];
  for (let l = 0; l < 6; l++) {
    const s = layers[l]; A.set(s, l * S * S * 4); let o = l * S * S * 4;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++, o += 4) {
      const i = y * S + x, xm = y * S + (x + S - 1) % S, xp = y * S + (x + 1) % S, ym = ((y + S - 1) % S) * S + x, yp = ((y + 1) % S) * S + x;
      const nx = (s[xm * 4 + 3] - s[xp * 4 + 3]) / 255 * k[l], ny = (s[ym * 4 + 3] - s[yp * 4 + 3]) / 255 * k[l], il = 1 / Math.sqrt(nx * nx + ny * ny + 1), h = s[i * 4 + 3] / 255;
      B[o] = (nx * il * .5 + .5) * 255; B[o + 1] = (ny * il * .5 + .5) * 255; B[o + 2] = Math.min(1, rough[l] + .12 * (.5 - h)) * 255; B[o + 3] = Math.min(1, .45 + h * .85) * 255;
    }
    await tick();
  }
  rt.dispose(); m.dispose();
  const arr = (d, srgb) => { const t = new THREE.DataArrayTexture(d, S, S, 6); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; };
  return { A: arr(A, true), B: arr(B, false), rockRaw: layers[2] };
}

// ---- bitki dokuları
const tex = (c, rep) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
// Yarı saydam kenarlarda siyah hale oluşmasın diye alttaki rengi doldurur
function bleed(x, w, h, rgb) { const d = x.getImageData(0, 0, w, h); for (let i = 0; i < d.data.length; i += 4) if (d.data[i + 3] < 8) { d.data[i] = rgb[0]; d.data[i + 1] = rgb[1]; d.data[i + 2] = rgb[2]; d.data[i + 3] = 1; } x.putImageData(d, 0, 0); }
export function needleTexture() {
  const [c, x] = canvas(256, 512), r = rng(3); x.lineCap = 'round';
  const twig = (x0, y0, an, l, w) => {
    const x1 = x0 + Math.cos(an) * l, y1 = y0 + Math.sin(an) * l; x.strokeStyle = '#5a4632'; x.lineWidth = w; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke();
    for (let i = 0; i < l * 1.5; i++) { const t = r(), px = x0 + (x1 - x0) * t, py = y0 + (y1 - y0) * t, s = r() < .5 ? -1 : 1, a = an + s * (.5 + r() * .55), nl = 9 + r() * 9, v = 105 + r() * 110; x.strokeStyle = `rgb(${v * .50 | 0},${v * .72 | 0},${v * .42 | 0})`; x.lineWidth = 1.5; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * nl, py + Math.sin(a) * nl); x.stroke(); }
  };
  for (let i = 0; i < 30; i++) { const t = i / 30, y = 500 - t * 440, w = (1 - t * .8) * 112; for (const s of [-1, 1]) twig(128, y, -Math.PI / 2 + s * (1.0 - t * .25), w * (.8 + r() * .35), 2); }
  twig(128, 510, -Math.PI / 2, 495, 5); bleed(x, 256, 512, [70, 100, 58]); return tex(c);
}
export function leafTexture() {
  const [c, x] = canvas(512), r = rng(8); x.lineCap = 'round';
  for (let i = 0; i < 14; i++) { x.strokeStyle = '#8a8378'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(256, 300); x.quadraticCurveTo(256 + (r() - .5) * 200, 256 + (r() - .5) * 200, 60 + r() * 392, 60 + r() * 392); x.stroke(); }
  for (let i = 0; i < 420; i++) {
    const a = r() * 6.283, lobe = .62 + .22 * Math.sin(a * 3 + 1) + .16 * Math.sin(a * 5 + 2.2), d = Math.pow(r(), .62) * 225 * lobe, s = 10 + r() * 9, v = 105 + 135 * (i / 420) * (.65 + r() * .5);
    x.save(); x.translate(256 + Math.cos(a) * d, 256 + Math.sin(a) * d); x.rotate(r() * 6.283); const g = x.createLinearGradient(0, -s * .5, 0, s * .5); g.addColorStop(0, `rgb(${v | 0},${v | 0},${v * .93 | 0})`); g.addColorStop(1, `rgb(${v * .74 | 0},${v * .76 | 0},${v * .7 | 0})`);
    x.fillStyle = g; x.beginPath(); x.moveTo(-s, 0); x.bezierCurveTo(-s * .4, -s * .75, s * .5, -s * .55, s, 0); x.bezierCurveTo(s * .5, s * .55, -s * .4, s * .75, -s, 0); x.fill(); x.strokeStyle = 'rgba(60,60,50,.4)'; x.lineWidth = 1; x.beginPath(); x.moveTo(-s, 0); x.lineTo(s, 0); x.stroke(); x.restore();
  }
  bleed(x, 512, 512, [165, 165, 150]); return tex(c);
}
export function barkTexture(birch) {
  const [c, x] = canvas(256, 512), r = rng(birch ? 4 : 6); x.fillStyle = birch ? '#cfcac0' : '#5b4a3a'; x.fillRect(0, 0, 256, 512);
  if (birch) { for (let i = 0; i < 230; i++) { const y = r() * 512, w = 6 + r() * 60, v = r() < .25 ? '30,26,24' : '140,130,120'; x.fillStyle = `rgba(${v},${.3 + r() * .6})`; x.fillRect(r() * 256 - 20, y, w, 1 + r() * 4); } }
  else for (let i = 0; i < 2600; i++) { const px = r() * 256, y = r() * 560 - 40, v = 40 + r() * 90; x.strokeStyle = `rgba(${v * 1.15 | 0},${v * .95 | 0},${v * .78 | 0},.5)`; x.lineWidth = 1 + r() * 3.5; x.beginPath(); x.moveTo(px, y); x.lineTo(px + (r() - .5) * 8, y + 14 + r() * 40); x.stroke(); }
  return tex(c, true);
}
export function softDot() { const [c, x] = canvas(128), g = x.createRadialGradient(64, 64, 0, 64, 64, 64), r = rng(2); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(.45, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); x.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 46; i++) { const a = r() * 6.283, d = 18 + r() * 44, px = 64 + Math.cos(a) * d, py = 64 + Math.sin(a) * d, q = 5 + r() * 14, k = x.createRadialGradient(px, py, 0, px, py, q); k.addColorStop(0, 'rgba(0,0,0,.4)'); k.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = k; x.fillRect(0, 0, 128, 128); } return tex(c); }
