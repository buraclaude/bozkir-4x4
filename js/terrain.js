// Arazi çizimi: CDLOD ızgarası, zemin karışımı, tekerlek izleri, çimen ve su
import * as THREE from 'three';
import { N, CELL, HALF, SIZE, DN, DSIZE } from './world.js';

export const U = {           // tüm malzemelerin paylaştığı değerler
  uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uCamDir: { value: new THREE.Vector3() }, uCar: { value: new THREE.Vector3() }, uCarInv: { value: new THREE.Matrix4() },
  uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uFogCol: { value: new THREE.Color() }, uZen: { value: new THREE.Color() }, uHaze: { value: .001 },
  uSnow: { value: 0 }, uWet: { value: 0 }, uLeaves: { value: 0 }, uWater: { value: 0 }, uRain: { value: 0 }, uWind: { value: 1 }, uWindV: { value: new THREE.Vector3() }, uWOff: { value: new THREE.Vector3() }, uCS: { value: new THREE.Vector3() }, uCSO: { value: new THREE.Vector3() },
  uGrass: { value: new THREE.Color() }, uGrass2: { value: new THREE.Color() }, uGrassH: { value: 1 }, uFlower: { value: 0 }, uMud: { value: new THREE.Color() }, uDesert: { value: 0 },
  tH: { value: null }, tD: { value: null }, tDN: { value: null }, tS: { value: null }, tN: { value: null }, tA: { value: null }, tB: { value: null }, tTrack: { value: null }
};
// Güneşe doğru ısınan, vadilerde yoğunlaşan atmosfer sisi
export const FOG_PARS = /* glsl */`
uniform vec3 uSun,uSunCol,uFogCol,uCam,uCS,uCSO; uniform float uHaze;
float csh(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float csn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(csh(i),csh(i+vec2(1,0)),f.x),mix(csh(i+vec2(0,1)),csh(i+vec2(1,1)),f.x),f.y);}
float cloudSh(vec3 w){if(uCS.x<.01)return 1.;vec2 p=(w.xz-w.y*uSun.xz/max(uSun.y,.15)-uCSO.xz)/190.+50.;float n=csn(p)*.62+csn(p*2.3+7.)*.27+csn(p*5.1)*.11;return 1.-uCS.x*smoothstep(uCS.y,uCS.y+.2,n);}
vec3 airFog(vec3 c,vec3 w){vec3 d=w-uCam;float l=length(d);d/=max(l,1e-3);
 float k=.013;float hy=max(uCam.y,-5.);float a=uHaze*exp(-k*hy)*(abs(d.y)<1e-3?l:(1.-exp(-k*l*d.y))/(k*d.y));
 float f=1.-exp(-max(a,0.)*1.15);float s=pow(max(dot(d,uSun),0.),7.);return mix(c,uFogCol+uSunCol*s*.16,f);}
`;
export const TERR = /* glsl */`
#define TN ${N}
uniform highp sampler2D tH; uniform highp sampler2D tD; uniform sampler2D tS;
float tf(int x,int y){return texelFetch(tH,clamp(ivec2(x,y),ivec2(0),ivec2(TN-1)),0).r;}
vec4 cr(float t){float a=t*t,b=a*t;return .5*vec4(-b+2.*a-t,3.*b-5.*a+2.,-3.*b+4.*a+t,b-a);}
float macroH(vec2 w){vec2 g=(w+${HALF}.)/${CELL}.;ivec2 i=ivec2(floor(g));vec2 f=fract(g);vec4 a=cr(f.x),b=cr(f.y);float s=0.;
 for(int j=0;j<4;j++){int y=i.y+j-1;s+=b[j]*(a.x*tf(i.x-1,y)+a.y*tf(i.x,y)+a.z*tf(i.x+1,y)+a.w*tf(i.x+2,y));}return s;}
float detH(vec2 w){vec2 g=w*${(DN / DSIZE).toFixed(1)};ivec2 i=ivec2(floor(g));vec2 f=fract(g);
 #define DF(ox,oy) texelFetch(tD,ivec2(i.x+ox,i.y+oy)&${DN - 1},0).r
 return mix(mix(DF(0,0),DF(1,0),f.x),mix(DF(0,1),DF(1,1),f.x),f.y);}
vec4 splat(vec2 w){return textureLod(tS,((w+${HALF}.)/${CELL}.+.5)/${N}.,0.);}
// tekerlek izi: x derinlik (25 cm = 1), y iz koyuluğu, z kenara yığılan toprak
#define RUT uniform sampler2D tTrack; uniform vec3 uCar; float rutH(vec2 w){vec2 d=abs(w-uCar.xz);float k=1.-smoothstep(50.,59.,max(d.x,d.y));if(k<=0.)return 0.;vec4 t=textureLod(tTrack,w/128.,0.);return (t.z*.32-t.x)*.25*k;}
float amp(vec4 s){return mix(mix(.16,.06,s.r),.30,s.b)*(1.-.5*s.a);}
`;

export function bind(mat, patch) {
  mat.onBeforeCompile = sh => { for (const k in U) sh.uniforms[k] = U[k]; if (mat.userData.u) Object.assign(sh.uniforms, mat.userData.u); patch(sh); if (sh.fragmentShader.includes('cloudSh(')) sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nfloat cshd=cloudSh(vWPos);reflectedLight.directDiffuse*=cshd;reflectedLight.directSpecular*=cshd;'); mat.userData.shader = sh; };
  mat.customProgramCacheKey = () => patch.toString() + (mat.userData.key || ''); // aksi halde farklı yamalar aynı programı paylaşır
  return mat;
}
// Dünya konumu + sis ekleyen genel yama
export function withFog(sh) {
  if (!sh.vertexShader.includes('vWPos')) {
    sh.vertexShader = 'varying vec3 vWPos;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
    { vec4 wq=vec4(transformed,1.);
    #ifdef USE_INSTANCING
      wq=instanceMatrix*wq;
    #endif
    vWPos=(modelMatrix*wq).xyz; }`);
    sh.fragmentShader = 'varying vec3 vWPos;\n' + sh.fragmentShader;
  }
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FOG_PARS).replace('#include <opaque_fragment>', 'outgoingLight=airFog(outgoingLight,vWPos);\n#include <opaque_fragment>');
}

const GRID = 16, LEAF = 2, RK = 5, LEVELS = 11;
export const TRACK_W = 128, TRACK_N = 2048;

export class Terrain {
  constructor(world, tex, renderer, scene) {
    this.world = world; this.renderer = renderer;
    const fl = (d, n) => { const t = new THREE.DataTexture(d, n, n, THREE.RedFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; };
    const by = (d, n, rep) => { const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat, THREE.UnsignedByteType); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t; };
    U.tH.value = fl(world.H, N); U.tD.value = fl(world.D, DN); U.tS.value = by(world.splat, N); U.tN.value = by(world.nrm, N);
    const dn = new Uint8Array(DN * DN * 4), D = world.D, q = DSIZE / DN * 2;
    for (let j = 0; j < DN; j++) for (let i = 0; i < DN; i++) { const c = (j * DN + i) * 4, gx = (D[j * DN + (i + 1) % DN] - D[j * DN + (i + DN - 1) % DN]) / q, gz = (D[((j + 1) % DN) * DN + i] - D[((j + DN - 1) % DN) * DN + i]) / q; dn[c] = 128 + gx * 42; dn[c + 1] = 128 + gz * 42; dn[c + 2] = 128 + D[j * DN + i] * 160; dn[c + 3] = 255; }
    U.tDN.value = by(dn, DN, true); U.tA.value = tex.A; U.tB.value = tex.B;
    this.makeTracks(); this.makeGround(scene); this.makeGrass(scene); this.makeWater(scene);
  }
  makeGround(scene) {
    const g = new THREE.InstancedBufferGeometry(), p = [], ix = [], n = [];
    for (let j = 0; j <= GRID; j++) for (let i = 0; i <= GRID; i++) { p.push(i / GRID, 0, j / GRID); n.push(0, 1, 0); }
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) { const a = j * (GRID + 1) + i, b = a + 1, c = a + GRID + 1, d = c + 1; ((i + j) & 1) ? ix.push(a, c, b, b, c, d) : ix.push(a, c, d, a, d, b); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(ix);
    this.inst = new THREE.InstancedBufferAttribute(new Float32Array(3 * 2400), 3); this.inst.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aP', this.inst);
    const m = bind(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), sh => {
      sh.vertexShader = 'attribute vec3 aP; varying vec3 vWPos; uniform vec3 uCam;\n' + TERR + 'RUT\n' + sh.vertexShader.replace('#include <begin_vertex>', /* glsl */`
        vec2 g=position.xz*${GRID}.; float R=aP.z*${RK}.; float d0=distance(aP.xy+position.xz*aP.z,uCam.xz);
        float k=clamp((d0-.8*R)/(.18*R),0.,1.); g-=fract(g*.5)*2.*k; vec2 w=aP.xy+g/${GRID}.*aP.z;
        vec4 sp=splat(w); vec3 transformed=vec3(w.x,macroH(w)+detH(w)*amp(sp)*(1.-smoothstep(45.,85.,d0)),w.y); if(d0<60.)transformed.y+=rutH(w); vWPos=transformed;`);
      sh.fragmentShader = /* glsl */`varying vec3 vWPos; uniform mediump sampler2DArray tA,tB; uniform sampler2D tS,tN,tDN,tTrack;
        uniform vec3 uCar,uGrass,uGrass2,uMud; uniform mat4 uCarInv; uniform float uSnow,uWet,uLeaves,uWater,uTime,uRain,uDesert;
        vec4 la(vec2 u,float l){return texture(tA,vec3(u,l));} vec4 lb(vec2 u,float l){return texture(tB,vec3(u,l));}
        ` + sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FOG_PARS)
        .replace('#include <map_fragment>', /* glsl */`
        vec2 w=vWPos.xz; float dist=distance(vWPos,uCam); vec2 muv=((w+${HALF}.)/${CELL}.+.5)/${N}.;
        vec4 sp=texture2D(tS,muv), nm=texture2D(tN,muv); vec4 dn=texture2D(tDN,w/${DSIZE}.); vec4 dn2=texture2D(tDN,w/211.); vec4 dn3=texture2D(tDN,w.yx/53.);
        vec2 N0=nm.xy*2.-1.; vec3 gN=vec3(N0.x,sqrt(max(.05,1.-dot(N0,N0))),N0.y);
        float am=mix(mix(.16,.06,sp.r),.30,sp.b); gN=normalize(gN-vec3((dn.x-.502)*3.05,0.,(dn.y-.502)*3.05)*am*(1.-smoothstep(60.,130.,dist))*1.6);
        float mac=dn2.z*.6+dn3.z*.4; vec2 uv=w/3.1, uv2=mat2(.8,.6,-.6,.8)*w/11.7; float far=smoothstep(8.,70.,dist);
        // izler
        vec2 tu=w/${TRACK_W}.; float tw=1.-smoothstep(54.,62.,max(abs(w.x-uCar.x),abs(w.y-uCar.z))); vec4 tr=vec4(0.); vec2 tg=vec2(0.);
        if(tw>0.&&dist<90.){ tr=texture2D(tTrack,tu)*tw; float e=1.2/${TRACK_N}.; tg=vec2(texture2D(tTrack,tu+vec2(e,0.)).x-texture2D(tTrack,tu-vec2(e,0.)).x,texture2D(tTrack,tu+vec2(0.,e)).x-texture2D(tTrack,tu-vec2(0.,e)).x)*tw; }
        // katman ağırlıkları
        float nz=(mac-.5); float wT=smoothstep(.30,.62,sp.r+nz*.5), wR=smoothstep(.35,.65,sp.b+nz*.35), wS=smoothstep(.3,.7,sp.a+nz*.4), wM=smoothstep(.28,.62,sp.g+nz*.5);
        vec4 gA=mix(la(uv,0.),la(uv2,0.),.35+.4*far), gB=lb(uv,0.); vec3 gcol=mix(uGrass,uGrass2,smoothstep(.35,.68,mac+(nm.b-.5)*.5)); float gl=dot(gA.rgb,vec3(.3,.55,.15)); gA.rgb=mix(gA.rgb*1.1,gcol*gl*4.2,.8);
        if(uDesert>.5){ vec4 q=mix(la(uv*1.9,3.),la(uv2*1.7,3.),.3+.3*far); gA=vec4(mix(mix(vec3(.52,.33,.18),vec3(.60,.42,.25),mac),gcol,.18)*(.5+.95*q.a),q.a); gB=lb(uv*1.9,3.); }
        float bare=smoothstep(.60,.76,dn3.z+nz*.3)*.75; vec4 dA=mix(la(uv*.9+.3,1.),la(uv2,1.),.4*far),dB=lb(uv*.9+.3,1.);
        vec4 C=mix(gA,dA,bare); vec4 M=mix(gB,dB,bare);
        float lf=uLeaves*smoothstep(.05,.5,nm.a+nz*.6); if(lf>.01){ vec4 a=mix(la(uv*1.1,4.),la(uv2,4.),.4*far); float b=smoothstep(.3,.7,lf+(a.a-.5)*.7); C=mix(C,a,b); M=mix(M,lb(uv*1.1,4.),b); }
        vec4 tA1=mix(la(uv*1.9,3.),la(uv2*1.7,3.),.3+.3*far),tB1=lb(uv*1.9,3.); tA1.rgb=mix(tA1.rgb,vec3(.45,.345,.235)*(.6+.9*tA1.a),.62); { float b=smoothstep(.35,.65,wT+(tA1.a-C.a)*.45); float gd=smoothstep(.40,.60,dn3.z+(dn.z-.5)*.35); vec4 dl=dA; dl.rgb*=1.25; vec4 t2=mix(tA1,dl,gd*.8); C=mix(C,t2,b); M=mix(M,mix(tB1,dB,gd*.8),b); }
        { vec4 a=tA1,bb=tB1; a.rgb=mix(a.rgb,vec3(.42,.36,.27),.45); float b=wS;
          if(uDesert>.5){ float g=.5+.5*tA1.a; vec3 sc=mix(vec3(.60,.365,.185),vec3(.70,.46,.255),mac)*(.86+.2*g); a.rgb=sc; float wv=w.x*.82+w.y*.57+.35*sin(w.y*.21+w.x*.07)+.9*(dn3.z-.5)+dn.z*.22; float rp=sin(wv*21.); float nr=(1.-smoothstep(7.,34.,dist))*(1.-wT*.85)*smoothstep(.36,.62,dn3.z+(mac-.5)*.6); bb=vec4(.5+vec2(.82,.57)*cos(wv*21.)*.075*nr,.93,1.); a.rgb*=1.+rp*.045*nr; a.a=.5; b=max(wS,.35); }
          C=mix(C,a,b); M=mix(M,bb,b); }
        vec3 rk=vec3(0.); if(wR>.001){ vec3 an=pow(abs(gN),vec3(4.)); an/=an.x+an.y+an.z; vec3 q=vWPos/6.3; vec4 a=la(q.zy,2.)*an.x+la(q.xz,2.)*an.y+la(q.xy,2.)*an.z; vec4 a2=la(q.xz*.23,2.); { vec4 fa=mix(la(q.zy*.19,2.)*an.x+la(q.xz*.19,2.)*an.y+la(q.xy*.19,2.)*an.z,la(q.zy*.071+.4,2.)*an.x+la(q.xz*.071+.4,2.)*an.y+la(q.xy*.071+.4,2.)*an.z,smoothstep(120.,500.,dist)*.65); a=mix(a,fa,.25+.65*smoothstep(15.,90.,dist)); a.rgb*=mix(vec3(.82,.80,.78),vec3(1.12,1.08,1.0),mac); if(uDesert>.5){ float yy=vWPos.y+(mac-.5)*3.+(dn.z-.5)*1.2; float s1=sin(yy*1.35)*.5+.5,s2=sin(yy*.47+1.)*.5+.5,s3=fract(sin(floor(yy*.8)*12.98)*43758.5); vec3 st=mix(vec3(.50,.215,.11),vec3(.74,.45,.27),s1*.45+s3*.4); st=mix(st,vec3(.80,.62,.44),smoothstep(.8,.97,s2)*.7); a.rgb=st*(.45+dot(a.rgb,vec3(.33))*1.9); } } vec4 b=lb(q.zy,2.)*an.x+lb(q.xz,2.)*an.y+lb(q.xy,2.)*an.z; float k=smoothstep(.3,.7,wR+(a.a-.5)*.5); C=mix(C,a,k); M=mix(M,b,k); }
        vec3 albedo=C.rgb; float rough=M.b, ao=M.a; vec2 tn=(M.xy*2.-1.);
        // çamur, ıslaklık ve su birikintisi
        float sh0=smoothstep(uWater+.9,uWater+.05,vWPos.y); float wet=clamp(max(uWet*(.45+wM*.6+(nm.b-.5)*.4),sh0),0.,1.);
        float mudK=wM*(1.-wR)*(.35+.65*max(uWet,.15)); albedo=mix(albedo,uMud*(.7+.9*C.a),mudK*.85); rough=mix(rough,.72,mudK);
        float dep=tr.y; 
        if(uSnow<.5){ float soft=clamp(.25+mudK+wet*.4,0.,1.); albedo=mix(albedo,mix(albedo*.62,uMud*(.6+.8*C.a),.45+.4*mudK),dep*soft*(1.-wR)); rough=mix(rough,mix(.8,.4,wet),dep*soft); ao*=1.-.35*dep*soft; }
        float pud=uWet*wM*(1.-wR)*smoothstep(.52,.40,C.a*.35+dn.z*.65+(1.-uWet)*.3-dep*.05)*step(uSnow,.5);
        albedo*=mix(1.,.55,wet*(1.-.3*rough)); rough=mix(rough,.34,wet*.75); albedo=mix(albedo,uMud*.45,pud*.75); pud=max(pud,smoothstep(.30,.62,tr.x)*smoothstep(.3,.8,uWet)*(1.-uSnow)*.9); rough=mix(rough,.045,smoothstep(.2,.8,pud)); tn*=1.-smoothstep(.2,.8,pud);
        // kar
        float sn=0.; if(uSnow>0.){ sn=uSnow*smoothstep(.50,.72,gN.y+nz*.25+(1.-C.a)*.12-wR*.12)*mix(1.,.80+.5*(C.a<.5?1.:0.),wT*.4); vec4 a=mix(la(uv*.8,5.),la(uv2,5.),.5),b=lb(uv*.8,5.);
          float pk=clamp(wT*.55,0.,1.); vec3 sc=a.rgb*mix(1.,.86,pk); sc=mix(sc,albedo*.8+.12,pk*smoothstep(.45,.62,mac)*.55); sc=mix(sc,sc*vec3(.66,.72,.80),dep*.8); sc=mix(sc,albedo*.9,smoothstep(.75,1.,dep)*.28*(1.-sn*.3));
          albedo=mix(albedo,sc,sn); rough=mix(rough,mix(b.b,.5,pk),sn); tn=mix(tn,(b.xy*2.-1.)*.7,sn); ao=mix(ao,b.a,sn); }
        { float rd=smoothstep(.05,.55,tr.x)*(1.-wR); ao*=1.-.55*rd; albedo*=mix(vec3(1.),uSnow>.5?vec3(.66,.73,.82):vec3(.74,.72,.70),rd); float bk=smoothstep(.25,.9,tr.z)*smoothstep(.05,.3,max(tr.x,.2)); tn+=(dn.xy-.5)*bk*1.1; }
        float tk=(1.-far*.7); vec3 tN=normalize(gN+vec3(tn.x,0.,tn.y)*tk*(1.-.6*far)+vec3(tg.x,0.,tg.y)*2.5*(1.-smoothstep(.2,.8,pud)));
        if(uRain>.01&&pud>.3&&dist<40.){ vec2 rp=w*7.; vec2 ri=floor(rp),rf=fract(rp)-.5; float h=fract(sin(dot(ri,vec2(12.98,78.2)))*43758.5); float t=fract(uTime*1.3+h); float rr=length(rf); tN.xz+=normalize(rf+1e-3)*sin((rr-t*.5)*50.)*smoothstep(.08,.0,abs(rr-t*.5))*(1.-t)*.35*uRain; tN=normalize(tN); }
        // aracın altındaki temas gölgesi ve orman içi gölge
        vec3 cl=(uCarInv*vec4(vWPos,1.)).xyz; vec2 cb=abs(cl.xz)-vec2(.72,2.05); float cs=1.-smoothstep(-.35,.75,max(cb.x,cb.y)+max(0.,min(cb.x,cb.y))*.3); float car=cs*smoothstep(-2.2,-.7,cl.y)*.82*(1.-smoothstep(1.2,2.,abs(cl.y+.72)));
        ao*=1.-car; ao*=mix(1.,.72,nm.a*smoothstep(30.,120.,dist)); albedo*=mix(1.,.80,nm.a*smoothstep(60.,160.,dist)*(1.-uSnow*.5));
        diffuseColor.rgb=albedo;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(rough,.04,1.);')
        .replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(tN,0.)).xyz);')
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=ao; reflectedLight.indirectSpecular*=ao*ao; reflectedLight.directSpecular*=mix(.25,1.,smoothstep(.75,.3,rough)); reflectedLight.directDiffuse*=1.-car*.6;')
        .replace('#include <opaque_fragment>', 'if(uSnow>.5&&dist<45.){vec3 V=normalize(uCam-vWPos);vec2 gp=floor(w*90.);float h=fract(sin(dot(gp,vec2(127.1,311.7)))*43758.5);float h2=fract(h*57.3);vec3 fn=normalize(vec3(h-.5,.75,h2-.5));outgoingLight+=uSunCol*sn*step(.975,h2)*pow(max(dot(reflect(-uSun,fn),V),0.),24.)*1.2*(1.-dist/45.);}\noutgoingLight=airFog(outgoingLight,vWPos);\n#include <opaque_fragment>');
    });
    m.defines = { ...m.defines };
    this.ground = new THREE.Mesh(g, m); this.ground.frustumCulled = false; this.ground.receiveShadow = true; scene.add(this.ground);
    this.fr = new THREE.Frustum(); this.pm = new THREE.Matrix4(); this.box = new THREE.Box3();
  }
  // Dört-ağaç seçimi
  select(cam) {
    this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.fr.setFromProjectionMatrix(this.pm);
    const a = this.inst.array, cx = cam.position.x, cz = cam.position.z, { fr, box } = this; let n = 0;
    const rec = (x, z, s) => {
      if (x >= HALF || z >= HALF || x + s <= -HALF || z + s <= -HALF) return;
      box.min.set(x, -9, z); box.max.set(x + s, 420, z + s); if (!fr.intersectsBox(box)) return;
      const dx = Math.max(x - cx, 0, cx - x - s), dz = Math.max(z - cz, 0, cz - z - s), h = s / 2;
      if (s > LEAF && dx * dx + dz * dz < (h * RK) ** 2) { rec(x, z, h); rec(x + h, z, h); rec(x, z + h, h); rec(x + h, z + h, h); }
      else if (n < 2400) { a[n * 3] = x; a[n * 3 + 1] = z; a[n * 3 + 2] = s; n++; }
    };
    const root = LEAF * 2 ** LEVELS; rec(-root / 2, -root / 2, root);
    this.ground.geometry.instanceCount = n; this.inst.clearUpdateRanges(); this.inst.addUpdateRange(0, n * 3); this.inst.needsUpdate = true;
  }
  // ---- tekerlek izleri: aracın çevresinde kayan (toroidal) harita
  makeTracks() {
    this.rt = new THREE.WebGLRenderTarget(TRACK_N, TRACK_N, { depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearFilter });
    U.tTrack.value = this.rt.texture; const g = new THREE.BufferGeometry(), M = 1400; this.tMax = M; this.seg = new Map(); this.segN = 0;
    this.tp = new THREE.BufferAttribute(new Float32Array(M * 18), 3); this.ta = new THREE.BufferAttribute(new Float32Array(M * 24), 4); g.setAttribute('position', this.tp); g.setAttribute('aT', this.ta);
    const m = new THREE.ShaderMaterial({ vertexShader: 'attribute vec4 aT;varying vec4 vT;void main(){vT=aT;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'varying vec4 vT;void main(){float a=abs(vT.x);float e=1.-smoothstep(.46,.72,a);float l=fract(vT.y*9.+a*1.0);float tr=mix(.72,1.,smoothstep(.1,.25,l)*(1.-smoothstep(.65,.8,l)));float bm=smoothstep(.60,.76,a)*(1.-smoothstep(.80,1.,a));gl_FragColor=vec4(e*(.90+.10*tr)*vT.w,e*tr*vT.z,bm*vT.w,1.);}', depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    this.tMesh = new THREE.Mesh(g, m); this.tMesh.frustumCulled = false; this.tScene = new THREE.Scene(); this.tScene.add(this.tMesh); this.tCam = new THREE.Camera(); this.tLast = [null, null, null, null]; this.tc = null; this.tn = 0;
  }
  clearTracks() { this.tc = null; this.tLast = [null, null, null, null]; this.seg.clear(); this.segN = 0; }
  // İz parçası: [ax, az, bx, bz, yol başı, yol sonu, koyuluk, derinlik, yarı genişlik]. Bellekte kalır, dönünce yeniden çizilir
  addSeg(q) { if (this.segN > 2.4e5) { const k = this.seg.keys().next().value; this.segN -= this.seg.get(k).length; this.seg.delete(k); } const k = Math.floor(q[0] / 16) * 4096 + Math.floor(q[1] / 16); let a = this.seg.get(k); if (!a) this.seg.set(k, a = []); a.push(q); this.segN++; this.fresh.push(q); }
  // Hayvan ayak izi
  print(x, z, yaw, w, l, d) { const s = Math.sin(yaw) * l, c = Math.cos(yaw) * l; this.addSeg([x - s, z - c, x + s, z + c, .03, .03, .7, d / .25, w]); }
  fresh = [];
  updateTracks(list) {
    const veh = list[0], r = this.renderer, px = TRACK_W / TRACK_N, cx = Math.floor(veh.p[0] / px), cz = Math.floor(veh.p[2] / px), old = r.getRenderTarget(), ac = r.autoClear, cc = r.getClearColor(new THREE.Color()).clone(), ca = r.getClearAlpha(); r.setClearColor(0, 0);
    const wipe = (x, y, w, h) => { this.rt.scissorTest = true; this.rt.scissor.set(x, y, w, h); r.setRenderTarget(this.rt); r.clear(true, false, false); };
    const mod = v => ((v % TRACK_N) + TRACK_N) % TRACK_N, H = TRACK_N / 2; let redo = null;
    if (!this.tc || Math.abs(cx - this.tc[0]) > H || Math.abs(cz - this.tc[1]) > H) { wipe(0, 0, TRACK_N, TRACK_N); this.tc = [cx, cz]; this.tLast.length = 0; redo = 0; }
    else {
      const strip = (o, n, f) => { const d = n - o; if (!d) return; const s = mod(d > 0 ? o + H : n - H), l = Math.abs(d), a = Math.min(l, TRACK_N - s); f(s, a); if (l > a) f(0, l - a); };
      if (Math.abs(cx - this.tc[0]) >= 16) { strip(this.tc[0], cx, (s, l) => wipe(s, 0, l, TRACK_N)); this.tc[0] = cx; redo = 60; }
      if (Math.abs(cz - this.tc[1]) >= 16) { strip(this.tc[1], cz, (s, l) => wipe(0, s, TRACK_N, l)); this.tc[1] = cz; redo = 60; }
    }
    const P = this.tp.array, T = this.ta.array, X = this.tc[0] * px, Z = this.tc[1] * px, lim = TRACK_W / 2 - .6; let n = 0;
    const flush = () => { if (!n) return; this.rt.scissorTest = false; this.tMesh.geometry.setDrawRange(0, n * 6); for (const [at, k] of [[this.tp, 18], [this.ta, 24]]) { at.clearUpdateRanges(); at.addUpdateRange(0, n * k); at.needsUpdate = true; } r.autoClear = false; r.setRenderTarget(this.rt); r.render(this.tScene, this.tCam); n = 0; };
    const f = v => v / TRACK_W, quad = q => {
      const [ax, az, bx, bz, d0, d1, I, dp, hw] = q; if (Math.max(Math.abs(ax - X), Math.abs(bx - X), Math.abs(az - Z), Math.abs(bz - Z)) > lim) return;
      const ox = Math.floor(f(ax)), oz = Math.floor(f(az)), dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, sx = -dz / l * hw, sz = dx / l * hw, ex = dx / l * .03, ez = dz / l * .03;
      const put = (kx, kz) => { if (n >= this.tMax) flush(); const c = [[ax + sx - ex, az + sz - ez, 1, d0], [ax - sx - ex, az - sz - ez, -1, d0], [bx + sx + ex, bz + sz + ez, 1, d1], [bx - sx + ex, bz - sz + ez, -1, d1]]; [0, 1, 2, 2, 1, 3].forEach((q, i) => { const o = (n * 6 + i) * 3, e = (n * 6 + i) * 4, v = c[q]; P[o] = (f(v[0]) - ox + kx) * 2 - 1; P[o + 1] = (f(v[1]) - oz + kz) * 2 - 1; T[e] = v[2]; T[e + 1] = v[3]; T[e + 2] = I; T[e + 3] = dp; }); n++; };
      const fx = f(ax) - ox, fz = f(az) - oz, e = .02, xs = fx < e ? [0, 1] : fx > 1 - e ? [0, -1] : [0], zs = fz < e ? [0, 1] : fz > 1 - e ? [0, -1] : [0]; for (const i of xs) for (const j of zs) put(i, j);
    };
    list.forEach((v, vi) => v.wheels.forEach((w, wi) => {
      const i = vi * 4 + wi; if (!w.contact || w.surf.type === 'ice') { this.tLast[i] = null; return; }
      const a = this.tLast[i], b = { x: w.c[0], z: w.c[2], d: 0 }; if (!a) { this.tLast[i] = b; return; } const l = Math.hypot(b.x - a.x, b.z - a.z); if (l > 4) { this.tLast[i] = b; return; } if (l < .14) return; b.d = a.d + l;
      const s = w.surf.type, I = Math.min(1, (s === 'rock' ? .12 : s === 'grass' ? .6 : s === 'trail' ? .5 : .85) + (this.world.season.snow && s !== 'rock' ? .25 : 0) + w.dig * 4 + (w.slip > 1.5 ? .25 : 0)); this.addSeg([a.x, a.z, b.x, b.z, a.d, b.d, I, s === 'rock' ? 0 : Math.min(1, (w.tot || 0) / .25), .25]); this.tLast[i] = b;
    }));
    if (redo !== null) for (const [k, a] of this.seg) { const kx = Math.floor(k / 4096), kz = k - kx * 4096, gx = (kz > 2048 ? kx + 1 : kx) * 16 + 8, gz = (kz > 2048 ? kz - 4096 : kz) * 16 + 8, m = Math.max(Math.abs(gx - X), Math.abs(gz - Z)); if (m > 76 || m < redo - 12) continue; for (const q of a) if (!redo || Math.max(Math.abs(q[0] - X), Math.abs(q[1] - Z)) > redo) quad(q); }
    else for (const q of this.fresh) quad(q);
    if (redo) for (const q of this.fresh) quad(q); this.fresh.length = 0; flush();
    r.autoClear = ac; r.setRenderTarget(old); r.setClearColor(cc, ca);
  }
  // Harita değişince yükseklik ve zemin dokularını yeniden yükle
  refresh() { for (const k of ['tH', 'tS', 'tN']) U[k].value.needsUpdate = true; this.clearTracks(); }
  // ---- çimen
  makeGrass(scene) {
    const G = 200, SP = .31, g = new THREE.InstancedBufferGeometry(), p = [], a = [], ix = []; let v = 0;
    let sd = 7; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    for (let b = 0; b < 6; b++) { const an = r() * 6.283, ox = (r() - .5) * .34, oz = (r() - .5) * .34, hh = .65 + r() * .55, ln = .15 + r() * .35, ba = v; for (const [s, t] of [[-1, 0], [1, 0], [-1, .5], [1, .5], [0, 1]]) { p.push(ox, t, oz); a.push(an, s, hh, ln); v++; } ix.push(ba, ba + 1, ba + 2, ba + 2, ba + 1, ba + 3, ba + 2, ba + 3, ba + 4); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(a, 4)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(ix);
    const id = new Float32Array(G * G * 2); for (let i = 0; i < G * G; i++) { id[i * 2] = i % G; id[i * 2 + 1] = Math.floor(i / G); }
    for (let i = G * G - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); for (let k = 0; k < 2; k++) { const t = id[i * 2 + k]; id[i * 2 + k] = id[j * 2 + k]; id[j * 2 + k] = t; } }
    g.setAttribute('aI', new THREE.InstancedBufferAttribute(id, 2)); g.instanceCount = G * G; this.grassMax = G * G;
    const m = bind(new THREE.MeshStandardMaterial({ roughness: .8, side: THREE.DoubleSide }), sh => {
      sh.vertexShader = /* glsl */`attribute vec4 aB; attribute vec2 aI; varying vec3 vWPos; varying vec3 vCol; varying float vT; uniform vec3 uCam,uCamDir,uGrass,uGrass2; uniform float uTime,uGrassH,uFlower,uSnow,uWind,uWater,uLeaves; uniform sampler2D tN; uniform mat4 uCarInv;
        float hh(vec2 p){uvec2 q=uvec2(ivec2(floor(p*2.))+65536);uint h=q.x*1664525u+q.y*1013904223u;h^=h>>16;h*=0x7feb352du;h^=h>>15;h*=0x846ca68bu;h^=h>>16;return float(h)/4294967296.;}\n` + TERR + 'RUT\n' + sh.vertexShader
        .replace('#include <beginnormal_vertex>', /* glsl */`
        vec2 base=floor(uCam.xz/${SP}); vec2 c=aI+floor((base-aI)/${G}.+.5)*${G}.; vec2 jt=vec2(hh(c+.5),hh(c+71.3)); vec2 w=(c+jt)*${SP}; float gd=distance(w,uCam.xz); float FR=${(G * SP / 2 - 1).toFixed(1)};
        vec4 sp=splat(w); vec2 muv=((w+${HALF}.)/${CELL}.+.5)/${N}.; vec4 nm=textureLod(tN,muv,0.); float h3=hh(c+11.7);
        float den=(1.-smoothstep(.08,.45,sp.r))*(1.-smoothstep(.2,.5,sp.b))*(1.-smoothstep(.2,.6,sp.a))*(1.-sp.g*.7)*mix(1.,.5,nm.a)*mix(1.,.16,uSnow);
        float keep=step(-1.5,dot(w-uCam.xz,uCamDir.xz))*step(h3,den*1.05)*(1.-smoothstep(FR-9.,FR,gd)); vec3 transformed=vec3(0.,-999.,0.); vec3 objectNormal=vec3(0.,1.,0.); vT=0.; vCol=vec3(0.);
        if(keep>.01){ vec2 N0=nm.xy*2.-1.; vec3 gn=normalize(vec3(N0.x,sqrt(max(.05,1.-dot(N0,N0))),N0.y));
          float gy=macroH(w)+detH(w)*amp(sp)+rutH(w); float t=position.y; float patchy=.55+.75*smoothstep(.25,.75,nm.b)+.4*(hh(floor(w/2.3))-.5);
          float H=.23*aB.z*uGrassH*patchy*(.7+.6*jt.x)*keep; float fl=step(1.-uFlower*smoothstep(.4,.75,nm.b)*1.6,hh(c+3.1))*step(.5,aB.w*2.2); H*=1.+fl*.5;
          vec2 tu=w/${TRACK_W}.; float tk=textureLod(tTrack,tu,0.).y*step(max(abs(w.x-uCar.x),abs(w.y-uCar.z)),60.); H*=1.-.82*smoothstep(.1,.5,tk);
          vec3 cl=(uCarInv*vec4(w.x,gy,w.y,1.)).xyz; float un=(1.-smoothstep(.75,1.15,abs(cl.x)))*(1.-smoothstep(2.1,2.6,abs(cl.z))); H*=1.-un*.65;
          float an=aB.x+jt.y*6.283; vec2 dir=vec2(cos(an),sin(an)); float wd=(sin(uTime*1.7+w.x*.35+w.y*.21)+.5*sin(uTime*3.9+w.x*1.1-w.y*.7))*.5*uWind;
          float bend=aB.w*t*t; vec2 off=position.xz+dir*(bend*H*1.3)+vec2(.8,.5)*(wd*.22+.1*uWind)*t*t*H; float wid=(.0048+.0010*gd)*(t<.75?1.:mix(0.,2.4,fl))*(1.-.35*t); 
          vec2 sd=vec2(-dir.y,dir.x); off+=sd*aB.y*wid; transformed=vec3(w.x+off.x,gy-.02+t*H*(1.-.25*aB.w),w.y+off.y); if(fl>.5&&t>.75)transformed.y+=.0;
          objectNormal=normalize(gn+vec3(dir.x,0.,dir.y)*.35); vT=t;
          float mac=hh(floor(w/1.7))*.35+nm.b*.65; vec3 gc=mix(uGrass,uGrass2,clamp(mac*.9+(h3-.5)*.5,0.,1.)); gc*=.85+.3*jt.y; vCol=gc*mix(.50,1.05,t); 
          if(fl>.5){ float q=hh(c+91.); vec3 fc=q<.4?vec3(.85,.80,.78):q<.7?vec3(.85,.62,.05):q<.88?vec3(.62,.10,.07):vec3(.36,.22,.68); vCol=mix(vCol,fc,smoothstep(.7,1.,t)); }
          vCol=mix(vCol,vec3(.85,.9,.96),uSnow*.55*t); }
        vWPos=transformed;`).replace('#include <begin_vertex>', '');
      sh.fragmentShader = 'varying vec3 vWPos; varying vec3 vCol; varying float vT;\n' + sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FOG_PARS).replace('#include <color_fragment>', 'diffuseColor.rgb=vCol;')
        .replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;')
        .replace('#include <aomap_fragment>', 'float tl=pow(max(dot(normalize(vWPos-uCam),uSun),0.),3.); reflectedLight.directDiffuse*=1.+tl*1.4*vT; reflectedLight.indirectDiffuse*=mix(.35,1.,vT); reflectedLight.directSpecular*=.35*vT; reflectedLight.indirectSpecular*=.3*vT;')
        .replace('#include <opaque_fragment>', 'outgoingLight=airFog(outgoingLight,vWPos);\n#include <opaque_fragment>');
    });
    this.grass = new THREE.Mesh(g, m); this.grass.frustumCulled = false; this.grass.receiveShadow = true; scene.add(this.grass);
  }
  // ---- su / buz
  makeWater(scene) {
    const g = new THREE.PlaneGeometry(SIZE * .8, SIZE * .8, 1, 1); g.rotateX(-Math.PI / 2);
    const m = bind(new THREE.MeshStandardMaterial({ transparent: true, roughness: .05, metalness: 0 }), sh => {
      withFog(sh);
      sh.fragmentShader = 'uniform float uTime,uSnow,uRain,uWater; uniform sampler2D tDN,tTrack; uniform mediump sampler2DArray tA; uniform vec3 uZen,uCar;\n' + TERR.replace('uniform sampler2D tS;', 'uniform sampler2D tS;') + sh.fragmentShader
        .replace('#include <map_fragment>', /* glsl */`vec2 w=vWPos.xz; float dist=distance(vWPos,uCam); vec2 hg=(w+${HALF}.)/${CELL}.; vec2 hf=fract(hg); ivec2 hi=ivec2(floor(hg));
          float gh=mix(mix(tf(hi.x,hi.y),tf(hi.x+1,hi.y),hf.x),mix(tf(hi.x,hi.y+1),tf(hi.x+1,hi.y+1),hf.x),hf.y); float dp=uWater-gh; if(dp<-.35)discard; dp=max(dp,0.);
          vec2 n1=texture2D(tDN,w/9.+vec2(uTime*.035,uTime*.02)).xy-.502,n2=texture2D(tDN,w.yx/23.-vec2(uTime*.018,uTime*.025)).xy-.502,n3=texture2D(tDN,w/3.1+vec2(-uTime*.07,uTime*.05)).xy-.502;
          vec2 wn=(n1*.5+n2*.6+n3*.3*(1.-smoothstep(10.,60.,dist)))*mix(.5,1.,uRain)*(1.-.7*smoothstep(40.,400.,dist)); vec3 V=normalize(uCam-vWPos); float al,rg;
          if(uSnow<.5){ vec3 deep=mix(vec3(.055,.085,.075),vec3(.012,.035,.045),smoothstep(0.,4.,dp)); float foam=smoothstep(.16,.0,dp+(n1.x+n3.y)*.5)*.5; float cd=distance(w,uCar.xz); foam=max(foam,smoothstep(.30,.42,texture2D(tDN,w/1.7+uTime*.1).z)*smoothstep(3.4,1.6,cd)*.35); diffuseColor.rgb=mix(deep,vec3(.75,.78,.78),foam); al=clamp(1.-exp(-dp*1.5)+foam*.6,0.,1.)*smoothstep(0.,.07,dp); rg=.06+foam*.5; }
          else { vec4 d1=texture2D(tDN,w/37.),d2=texture2D(tDN,w/7.); float sc=smoothstep(.42,.62,d1.z*.6+d2.z*.4); vec4 ck=texture(tA,vec3(w/9.,2.)); float cr=smoothstep(.40,.30,ck.a); vec3 ice=mix(vec3(.20,.33,.38),vec3(.10,.20,.26),smoothstep(0.,3.,dp)); ice=mix(ice,vec3(.62,.72,.76),cr*.55); vec3 sn=texture(tA,vec3(w/3.,5.)).rgb; diffuseColor.rgb=mix(ice,sn,sc*.9); rg=mix(.10+.25*ck.a*.4,.7,sc); al=1.; wn=mix((ck.rg-.5)*.02,(d2.xy-.502)*.5,sc); }
          diffuseColor.a=al; vec3 tN=normalize(vec3(-wn.x*1.3,1.,-wn.y*1.3));`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rg;').replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(tN,0.)).xyz);')
        .replace('outgoingLight=airFog', 'if(uSnow<.5){float F=.02+.98*pow(1.-max(dot(V,tN),0.),5.);diffuseColor.a=mix(diffuseColor.a,1.,F*smoothstep(0.,.1,dp));}\noutgoingLight=airFog');
    });
    this.water = new THREE.Mesh(g, m); this.water.receiveShadow = true; this.water.renderOrder = 1; scene.add(this.water);
  }
}
