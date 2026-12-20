// Gökyüzü, güneş, bulutlar, ortam yansıması
import * as THREE from 'three';
import { U } from './terrain.js';
import { TIMES } from './seasons.js';
import { lerp, smooth, clamp } from './util.js';
const FS = /* glsl */`
varying vec3 vD; uniform vec3 uSun,uSunCol,uFogCol,uZen; uniform float uTime,uCloud,uNight,uDisc,uEnv; uniform vec3 uGround;
float h(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<6;i++){s+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}
float cl(vec2 p){return fb(p+.35*vec2(n(p*.7),n(p*.7+9.)));}
void main(){ vec3 d=normalize(vD); float y=max(d.y,0.); float mu=dot(d,uSun);
 vec3 c=mix(uFogCol,uZen,pow(1.-exp(-y*4.2),.8)); c+=uSunCol*(.16*pow(max(mu,0.),7.)*(1.-y*.6)+.35*pow(max(mu,0.),90.)+.05*pow(max(mu,0.),2.)*exp(-y*5.));
 if(d.y>.005){ vec2 p=d.xz/(d.y+.10)*1.25+uTime*.0022; float f=cl(p); float cov=mix(.72,.30,uCloud); float den=smoothstep(cov,cov+.26,f);
  float l=cl(p+uSun.xz*.16/(abs(uSun.y)+.35)); float lit=clamp(.55+(f-l)*3.4,0.,1.); float thick=smoothstep(cov+.05,cov+.5,f);
  vec3 amb=mix(uFogCol,uZen,.35)*1.02+.02; vec3 cc=mix(amb*mix(.95,.55,thick),amb*.8+uSunCol*.20,lit*(1.-thick*.45)); cc+=uSunCol*pow(max(mu,0.),18.)*.5*(1.-thick); c=mix(c,cc,den*smoothstep(.0,.14,d.y)*.94);
  if(uNight>0.){ vec2 q=d.xz/(d.y+.4)*130.; vec2 i=floor(q); float s=h(i); float st=smoothstep(.42,.0,length(fract(q)-.5))*step(.984,s); c+=vec3(.8,.88,1.)*st*uNight*(1.-den)*(.25+.75*fract(s*97.))*.75*smoothstep(.02,.3,d.y); } }
 c+=uSunCol*uDisc*smoothstep(.99988,.99996,mu)*14.*(1.-uNight*.9);
 if(uNight>0.)c+=vec3(.9,.95,1.)*smoothstep(.99982,.9999,mu)*uDisc*1.4*uNight;
 if(uEnv>.5){ float a=atan(d.z,d.x); float tl=.035+.05*fb(vec2(a*7.,3.))+.03*n(vec2(a*60.,1.)); vec3 tr=uGround*.38; c=mix(c,tr,smoothstep(tl+.006,tl-.006,d.y)); c=mix(c,uGround*(.55+.45*n(d.xz/max(-d.y,.04)*2.)),smoothstep(-.015,-.05,d.y)); }
 gl_FragColor=vec4(c,1.); 
 if(uEnv<.5){
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 } }`;
export class Sky {
  constructor(renderer, scene) {
    this.renderer = renderer; this.scene = scene; this.pm = new THREE.PMREMGenerator(renderer);
    const u = { uSun: U.uSun, uSunCol: U.uSunCol, uFogCol: U.uFogCol, uZen: U.uZen, uTime: U.uTime, uCloud: { value: .4 }, uNight: { value: 0 }, uDisc: { value: 1 }, uEnv: { value: 0 }, uGround: { value: new THREE.Color() } }; this.u = u;
    const mk = env => new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: env, uniforms: env ? { ...u, uEnv: { value: 1 }, uDisc: { value: 0 } } : u, vertexShader: env ? 'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}' : 'varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}', fragmentShader: FS });
    const g = new THREE.SphereGeometry(10, 32, 24); this.dome = new THREE.Mesh(g, mk(false)); this.dome.material.depthTest = true; this.dome.frustumCulled = false; this.dome.renderOrder = .5; scene.add(this.dome);
    this.envScene = new THREE.Scene(); this.envScene.add(new THREE.Mesh(g, mk(true)));
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.sun.castShadow = true; const s = this.sun.shadow; s.mapSize.set(2048, 2048); s.bias = -.0004; s.normalBias = .035; s.radius = 2.2; s.camera.near = 1; s.camera.far = 320; this.ext = 46; Object.assign(s.camera, { left: -46, right: 46, top: 46, bottom: -46 }); scene.add(this.sun, this.sun.target);
  }
  set(season, ti) {
    const T = TIMES[ti], e = T.elev * Math.PI / 180, a = T.azim * Math.PI / 180, night = smooth(-2, -10, T.elev); const le = night > .5 ? .6 : Math.max(e, .07);
    U.uSun.value.set(Math.cos(le) * Math.sin(a), Math.sin(le), Math.cos(le) * Math.cos(a)).normalize();
    const el = Math.max(T.elev, 0), warm = smooth(34, 3, el), day = smooth(-8, 12, T.elev), C = season.skyTint;
    const ov = clamp((season.cloud - .4) * 1.6, 0, .6), sun = night > .5 ? [.10, .135, .21] : [lerp(1, 1.0, warm), lerp(.955, .56, warm), lerp(.88, .24, warm)], k = night > .5 ? 1 : 3.5 * season.sunMul * lerp(1, .86, warm);
    U.uSunCol.value.setRGB(sun[0] * k, sun[1] * k, sun[2] * k); this.sun.color.setRGB(...sun); this.sun.intensity = night > .5 ? 2.2 : k * 1.15;
    let z = [lerp(.075, .15, warm), lerp(.215, .23, warm), lerp(.60, .47, warm)], f = [lerp(.56, .80, warm), lerp(.70, .58, warm), lerp(.86, .46, warm)];
    if (T.elev > 12 && T.elev < 25) f = [.70, .735, .80];
    const g = (c, t, v) => c.map(x => lerp(x, v, t)); z = g(z, ov, .50); f = g(f, ov, .66); const b = lerp(.018, 1, day) * lerp(1, .86, ov);
    z = z.map((v, i) => v * b * C[i] * [1, 1, 1][i]); f = f.map((v, i) => v * b * C[i]); if (night > .5) { z = [.010, .017, .038]; f = [.028, .040, .064]; }
    U.uZen.value.setRGB(...z); U.uFogCol.value.setRGB(...f); U.uHaze.value = season.haze * (night > .5 ? .8 : T.elev < 25 ? 1.35 : 1);
    this.u.uCloud.value = season.cloud; this.u.uNight.value = night; const gr = season.snow ? [.72, .76, .82] : season.grass.map((v, i) => ((season.grass[0] + season.grass[1]) * .5 * .55 + v * .45) * .42 + season.mudCol[i] * .35), lum = f[1] * .8 + (night > .5 ? 0 : Math.sin(le) * .5 * season.sunMul); this.u.uGround.value.setRGB(...gr.map(v => v * lum));
    this.night = night > .5; if (this.env) this.env.dispose(); this.env = this.pm.fromScene(this.envScene, .012, .1, 50); this.scene.environment = this.env.texture; this.scene.environmentIntensity = this.night ? 1.8 : 1.05;
  }
  follow(p, fwd) {
    const s = this.sun, d = U.uSun.value, E = this.ext, tx = E * 2 / s.shadow.mapSize.x; const q = new THREE.Vector3(p[0] + fwd.x * 22, p[1], p[2] + fwd.z * 22);
    const m = new THREE.Matrix4().lookAt(d, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)), im = m.clone().invert(); q.applyMatrix4(im); q.x = Math.round(q.x / tx) * tx; q.y = Math.round(q.y / tx) * tx; q.applyMatrix4(m);
    s.target.position.copy(q); s.position.copy(q).addScaledVector(d, 150); s.target.updateMatrixWorld();
  }
}
