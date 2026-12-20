// Oyun döngüsü, kamera, girişler, gösterge
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { World, N, CELL, HALF, MAPS } from './world.js';
import { Vehicle } from './physics.js';
import { SEASONS as GREEN, DESERT, SURF_NAMES, TIMES } from './seasons.js';
import { VEHICLES, TIRES, UPGRADES } from './vehicles.js';
import { Missions, MISSIONS } from './missions.js';
import { makeGroundTextures } from './textures.js';
import { Terrain, U } from './terrain.js';
import { Flora } from './flora.js';
import { Sky } from './sky.js';
import { CarModel, PAINTS } from './car.js';
import { FX } from './fx.js';
import { Sound } from './audio.js';
import { Weather, MODES } from './weather.js';
import { Birds, Animals } from './life.js';
import { clamp, lerp, smooth, pause } from './util.js';

const $ = id => document.getElementById(id);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('bozkir.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('bozkir.' + k, JSON.stringify(v)); } catch { /* depolama kapalı olabilir */ } } };
const opt = { season: store.get('season', 1), time: store.get('time', 0), paint: store.get('paint', 0), wx: store.get('wx', 0), q: store.get('q', matchMedia('(pointer:coarse)').matches ? 0 : 1), mute: false, map: store.get('map', 0), tab: 'sur' };
// kayıt: para, sahip olunan araç, lastik ve parçalar, görev seviyeleri
const save = { money: 400, veh: 0, own: [0], tires: [0], tire: 0, up: {}, lv: [0, 0, 0, 0], ...store.get('save', {}) }, keep = () => store.set('save', save), upNow = () => ({ ...save.up, tire: save.tire }); let SEASONS = opt.map ? DESERT : GREEN;
const tl = v => v.toLocaleString('tr-TR') + ' ₺';
const progress = (p, t) => { $('bar').style.width = Math.round(p * 100) + '%'; if (t) $('loadmsg').textContent = t; };

let renderer, scene, camera, composer, bloom, world, terrain, flora, sky, car, fx, veh, wx, birds, animals, mis, gates = [], gateG = null; const cars = {}, npcs = {};
const snd = new Sound(), st = { playing: false, cam: 0, lights: false, bar: false, dirt: .12, orbit: [0, 0], orbT: 0, drag: null, msgT: 0, next: 0, t0: 0, run: false, lapT: 0, scale: 1 };
const keys = {}, inp = { throttle: 0, brake: 0, steer: 0, hand: 0 }, touch = { l: 0, r: 0, g: 0, b: 0 };

async function boot() {
  renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: opt.q === 0, powerPreference: 'high-performance', stencil: false });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .92; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.info.autoReset = false;
  scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(52, 1, .12, 4200);
  progress(.03, 'Dağlar ve dere yatağı oluşuyor'); await pause();
  world = new World(); await world.build(p => progress(.03 + p * .42), opt.map);
  progress(.47, 'Toprak, kaya ve çimen dokuları çiziliyor'); await pause(); let k = 0;
  const tex = await makeGroundTextures(renderer, async () => { progress(.47 + ++k * .02); await pause(); });
  world.setSeason(SEASONS[opt.season]); terrain = new Terrain(world, tex, renderer, scene); progress(.68, 'Orman dikiliyor'); await pause();
  flora = new Flora(world, renderer, scene, tex); sky = new Sky(renderer, scene); progress(.78, 'Araç montajı'); await pause();
  car = cars[save.veh] = new CarModel(scene, VEHICLES[save.veh]); await car.build(async () => { progress(.78 + (++k % 5) * .03); await pause(); }); car.setPaint(opt.paint); U.uDesert.value = opt.map;
  fx = new FX(scene, world); makeGates(); birds = new Birds(scene); animals = new Animals(scene, world, terrain); mis = new Missions(scene, world, terrain); mis.build(); veh = new Vehicle(world, VEHICLES[save.veh], upNow()); wx = new Weather(world, sky, fx, scene); wx.mode = opt.wx; wx.thunder = (d, k) => { if (!opt.mute && st.playing) snd.thunder(d, k); }; setupComposer(); applySeason(opt.season, opt.time); respawnStart();
  progress(.95, 'Son rötuşlar'); await pause(); frame(performance.now(), true); await (renderer.compileAsync ? renderer.compileAsync(scene, camera).catch(() => 0) : 0);
  progress(1); buildMenu(); $('load').hidden = true; $('menu').hidden = false; last = performance.now(); requestAnimationFrame(loop);
  window.oyun = { get veh() { return veh; }, get car() { return car; }, world, st, opt, save, camera, renderer, terrain, flora, sky, scene, animals, mis, setMap, setVehicle, startMission, buildMenu, applySeason, frame, inp, keys, U, setQuality, play, wx, snd, act, draw: () => composer.render() };
}
// ---------------- harita ve araç değişimi
async function setMap(m) {
  if (st.fading || m === opt.map) return; st.fading = true; opt.map = m; store.set('map', m); SEASONS = m ? DESERT : GREEN; mis.stop(veh); wx.mode = opt.wx; $('menu').hidden = true; $('load').hidden = false; progress(.05, m ? 'Kumullar ve kanyon oluşuyor' : 'Dağlar ve dere yatağı oluşuyor'); await pause(); await pause();
  await world.build(p => progress(.05 + p * .8), m); progress(.9, 'Bitkiler ve kayalar yerleşiyor'); await pause(); U.uDesert.value = m; world.setSeason(SEASONS[opt.season]); terrain.refresh(); flora.populate(); makeGates(); mis.build(); respawnStart(); applySeason(opt.season, opt.time); veh.repair(); st.fading = false; $('load').hidden = true; $('menu').hidden = false; buildMenu();
}
async function setVehicle(i) {
  if (st.fading) return; st.fading = true; $('fade').classList.add('on'); await new Promise(q => setTimeout(q, 320)); if (!cars[i]) { cars[i] = new CarModel(scene, VEHICLES[i]); await cars[i].build(pause); cars[i].setPaint(opt.paint); }
  mis.stop(veh); wx.mode = opt.wx; car.show(false); car = cars[i]; car.show(true); car.dry(wx.rain || 0); save.veh = i; keep(); const p = veh.p, y = Math.atan2(veh.B[2][0], veh.B[2][2]); veh = new Vehicle(world, VEHICLES[i], upNow()); veh.reset(p[0], p[2], y); terrain.tLast.length = 0; camInit = true; st.fading = false; $('fade').classList.remove('on'); buildMenu();
}
async function npcCar(i) { if (!npcs[i]) { npcs[i] = new CarModel(scene, VEHICLES[i], true); await npcs[i].build(pause); npcs[i].setPaint([5, 4, 2][i]); } return npcs[i]; }
// ---------------- görev akışı
async function startMission(i) {
  if (st.fading) return; st.fading = true; $('fade').classList.add('on'); await new Promise(q => setTimeout(q, 320)); respawnStart(); veh.repair(); const c = await mis.start(i, veh, save.lv[i], npcCar); if (c.path.length > 12) { const [p, q] = [c.path[3], c.path[9]]; veh.reset(p[0], p[1], Math.atan2(q[0] - p[0], q[1] - p[1])); terrain.tLast.length = 0; } wx.mode = c.id === 'kurtar' ? 3 : opt.wx; st.fading = false; $('fade').classList.remove('on'); play(c.note);
}
function endMission(q, quit) { wx.mode = opt.wx; veh.cargo = 0; if (veh.winch?.veh) veh.winch = null; st.run = false; st.next = 0; st.lapT = 0; showBest(); if (quit) return say('Görev bırakıldı'); if (q.ok) { save.money += q.pay; save.lv[q.i]++; keep(); snd.beep(1180, .35); } else snd.beep(300, .4); say(q.ok ? `${q.text}. ${tl(q.pay)} kazandın` : `${q.text}. Menüden yeniden dene`, 6); st.run = false; st.next = 0; }
function missionHud() { const c = mis.cur, g = mis.goal, d = g ? Math.hypot(g.x - veh.p[0], g.z - veh.p[2]) : 0; set('gate', c.info); set('best', c.name); set('time', fmt(c.t)); set('dist', g ? `${Math.round(d)} m` : ''); let t = g; if (c.path.length) { let b = 0, bd = 1e9; c.path.forEach((p, i) => { const q = (p[0] - veh.p[0]) ** 2 + (p[1] - veh.p[2]) ** 2; if (q < bd) { bd = q; b = i; } }); if (b < c.path.length - 14) { const p = c.path[b + 14]; t = { x: p[0], z: p[1] }; } } if (t) aim(t); gates.forEach(q => { q.mat.emissiveIntensity = .06; }); }
function respawnStart() { const T = world.trails[0], a = T[T.length - 12], b = T[T.length - 6]; veh.reset(a[0], a[1], Math.atan2(b[0] - a[0], b[1] - a[1])); camInit = true; st.next = 0; st.run = false; st.lapT = 0; terrain.clearTracks(); }

// ---------------- görüntü ayarları
const Grade = { uniforms: { tDiffuse: { value: null }, uA: { value: 1 }, uT: { value: 0 }, uS: { value: new THREE.Vector3() } }, vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `uniform sampler2D tDiffuse;uniform float uA,uT;uniform vec3 uS;varying vec2 vUv;void main(){vec2 c=vUv-.5;vec3 q=texture2D(tDiffuse,vUv).rgb;if(uS.z>.01){vec2 d=(uS.xy-vUv)/14.;float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);vec2 p=vUv+d*j;float s=0.,w=1.;for(int i=0;i<12;i++){vec2 e=step(vec2(0.),p)*step(p,vec2(1.));vec3 t=texture2D(tDiffuse,p).rgb;s+=smoothstep(.72,1.,dot(t,vec3(.4,.45,.15)))*w*e.x*e.y;w*=.93;p+=d;}q+=vec3(1.,.86,.66)*s/8.*uS.z*(1.-q)*smoothstep(1.1,.0,length((uS.xy-vUv)*vec2(1.5,1.)));}float l=dot(q,vec3(.3,.59,.11));q=mix(vec3(l),q,1.06);q=mix(q,q*q*(3.-2.*q),.22);q*=1.-dot(c,c)*.42;q+=(fract(sin(dot(gl_FragCoord.xy+uT,vec2(12.9898,78.233)))*43758.5453)-.5)*.014;gl_FragColor=vec4(q,1.);}` };
function setupComposer() {
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); composer = new EffectComposer(renderer, rt); composer.addPass(new RenderPass(scene, camera)); bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .16, .7, 1.1); { // tek bir bozuk piksel parlama geçişinde bütün ekrana yayılıp onu karartmasın
    const m = bloom.materialHighPassFilter, a = 'vec4 texel = texture2D( tDiffuse, vUv );'; if (m.fragmentShader.includes(a)) { m.fragmentShader = m.fragmentShader.replace(a, a + ' texel = vec4( min( max( texel.rgb, vec3( 0. ) ), vec3( 64. ) ), 1. );'); m.needsUpdate = true; } else console.warn('parlama koruması eklenemedi'); }
  composer.addPass(bloom); composer.addPass(new OutputPass()); composer.grade = new ShaderPass(Grade); composer.addPass(composer.grade); setQuality(opt.q);
}
function setQuality(q) {
  opt.q = q; store.set('q', q); st.scale = 1; st.capped = false; const s = sky.sun.shadow, n = [1024, 2048, 4096][q]; if (s.mapSize.x !== n) { s.mapSize.set(n, n); if (s.map) { s.map.dispose(); s.map = null; } }
  terrain.grass.geometry.instanceCount = Math.round(terrain.grassMax * [.28, .62, 1][q]); fx.setSeason(SEASONS[opt.season], [.4, .7, 1][q]); resize();
}
function resize() {
  const w = innerWidth, h = innerHeight, pr = Math.min(devicePixelRatio || 1, [.9, 1, 1.5][opt.q]) * st.scale; renderer.setPixelRatio(pr); renderer.setSize(w, h, false); composer.setPixelRatio(pr); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', () => { st.resize = true; });

function applySeason(i, t) {
  opt.season = i; opt.time = t; store.set('season', i); store.set('time', t); const s = SEASONS[i]; world.setSeason(s); U.uSnow.value = s.snow; U.uWet.value = s.wet; U.uLeaves.value = s.leaves; U.uWater.value = s.water; U.uRain.value = s.rain; U.uGrass.value.setRGB(...s.grass); U.uGrass2.value.setRGB(...s.grass2); U.uGrassH.value = s.grassH; U.uFlower.value = s.flowers; U.uMud.value.setRGB(...s.mudCol); U.uWind.value = i === 2 ? 1.5 : 1;
  terrain.water.position.y = s.water; terrain.water.visible = true; animals.set(s); mis.night(t > 1); terrain.clearTracks(); flora.setSeason(s); sky.set(s, t); fx.setSeason(s, [.4, .7, 1][opt.q]); fx.u.uLamp.value = 0; st.dark = sky.night; st.lights = sky.night || (t === 2) || i === 2; st.bar = false; st.dirt = [.3, .16, .22, .12][i]; wx.begin(s, i); car.dry(S0(s) ? wx.sev : wx.rain || 0); drawMap(); st.run = false; st.next = 0; st.lapT = 0; $('season').textContent = s.name; $('sub').textContent = `${TIMES[t].name}, ${s.temp}°C`; showBest(); if (veh && veh.depth > 1) recover();
}
async function changeSeason(i, t) { if (st.fading) return; st.fading = true; $('fade').classList.add('on'); await new Promise(r => setTimeout(r, 320)); applySeason(i, t); buildMenu(); await new Promise(r => setTimeout(r, 120)); $('fade').classList.remove('on'); st.fading = false; say(`${SEASONS[i].name}: ${SEASONS[i].note}`); }

// ---------------- parkur kapıları
function makeGates() {
  if (gateG) scene.remove(gateG); gateG = new THREE.Group(); scene.add(gateG); gates = []; $('best').textContent = '';
  const T = world.trails[0], n = 16, pole = new THREE.CylinderGeometry(.035, .045, 3.4, 10), fl = new THREE.PlaneGeometry(.62, 2.0, 8, 12); fl.translate(.33, 0, 0);
  for (let i = 0; i < n; i++) {
    const k = Math.round(i * T.length / n), a = T[k], b = T[(k + 3) % T.length], yaw = Math.atan2(b[0] - a[0], b[1] - a[1]), g = new THREE.Group(); const mat = new THREE.MeshStandardMaterial({ color: 0xe8531c, roughness: .7, side: THREE.DoubleSide, emissive: 0xe8531c, emissiveIntensity: .1 });
    mat.onBeforeCompile = s => { s.uniforms.uTime = U.uTime; s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed=position;transformed.z+=sin(position.x*5.-uTime*6.+position.y*1.5)*.10*position.x;'); };
    for (const s of [-1, 1]) { const ox = Math.cos(yaw) * s * 3.9, oz = -Math.sin(yaw) * s * 3.9, y = world.ground(a[0] + ox, a[1] + oz), p = new THREE.Mesh(pole, car.M.alu), f = new THREE.Mesh(fl, mat); p.position.set(a[0] + ox, y + 1.6, a[1] + oz); f.position.set(a[0] + ox, y + 2.25, a[1] + oz); f.rotation.y = yaw + .5; p.castShadow = f.castShadow = true; g.add(p, f); }
    gateG.add(g); gates.push({ x: a[0], z: a[1], mat });
  }
}
const fmt = v => { const t = Math.floor(v * 10 + 1e-6) / 10; return `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`; };
function showBest() { const b = store.get('best' + opt.season + (opt.map ? 'c' : ''), 0); $('best').textContent = b ? `En iyi ${fmt(b)}` : 'Henüz tur yok'; }
function gateLogic(dt) {
  const g = gates[st.next], d = Math.hypot(g.x - veh.p[0], g.z - veh.p[2]); if (st.run) st.lapT += dt;
  if (d < 6.5) {
    if (st.next === 0) { if (st.run) { const b = store.get('best' + opt.season + (opt.map ? 'c' : ''), 0), rec = !b || st.lapT < b; if (rec) store.set('best' + opt.season + (opt.map ? 'c' : ''), st.lapT); say(`Tur ${fmt(st.lapT)}${rec ? ', yeni rekor' : ''}. ${tl(rec ? 250 : 120)} kazandın`, 5); save.money += rec ? 250 : 120; keep(); showBest(); } st.run = true; st.lapT = 0; if (d) snd.beep(1180, .3); } else snd.beep(880, .14);
    st.next = (st.next + 1) % gates.length;
  }
  gates.forEach((q, i) => { q.mat.emissiveIntensity = i === st.next ? .75 : .06; });
  $('gate').textContent = st.run ? `Kapı ${st.next || gates.length}/${gates.length}` : 'Başlangıç kapısı'; $('time').textContent = fmt(st.lapT); $('dist').textContent = `${Math.round(d)} m`;
  aim(g);
}
function aim(g) {
  const a = Math.atan2(g.x - veh.p[0], g.z - veh.p[2]), f = new THREE.Vector3(); camera.getWorldDirection(f); $('arrow').style.transform = `rotate(${-(a - Math.atan2(f.x, f.z)) * 57.3}deg)`;
}

// ---------------- girişler
const say = (t, s = 2.6) => { $('msg').textContent = t; $('msg').classList.add('on'); st.msgT = s; };
function recover() { veh.winch = null; const t = world.nearestTrail(veh.p[0], veh.p[2]), f = veh.B ? Math.atan2(veh.B[2][0], veh.B[2][2]) : 0, y = Math.cos(t.yaw - f) < 0 ? t.yaw + Math.PI : t.yaw; veh.reset(t.x, t.z, y); camInit = true; if (mis.cur?.id === 'yuk') mis.cur.hp -= 10; say('Yola geri alındı'); }
const act = {
  cam() { st.cam = (st.cam + 1) % 5; st.orbit = [0, 0]; camInit = true; say(['Takip', 'Uzak takip', 'Sürücü koltuğu', 'Kaput', 'Süspansiyon'][st.cam] + ' kamerası', 1.4); },
  light() { st.lights = !st.lights; }, bar() { st.bar = !st.bar; },
  low() { if (Math.abs(veh.speed) > 3) return say('4L için 10 km/sa altına in'); veh.low = !veh.low; if (veh.gear > 1) veh.gear = 1; say(veh.low ? '4L: arazi vitesi, 2,9 kat tork' : '4H: yüksek vites'); },
  cen() { veh.lockC = !veh.lockC; say(veh.lockC ? 'Orta diferansiyel kilitli' : 'Orta diferansiyel açık'); }, rear() { veh.lockR = !veh.lockR; say(veh.lockR ? 'Arka diferansiyel kilitli' : 'Arka diferansiyel açık'); },
  tc() { veh.tc = !veh.tc; say(veh.tc ? 'Çekiş ve savrulma kontrolü açık' : 'Çekiş ve savrulma kontrolü kapalı'); }, psi() { veh.pressure = { 2.2: 1.6, 1.6: 1.1, 1.1: 2.2 }[veh.pressure]; say(`Lastik basıncı ${veh.pressure.toFixed(1)} bar` + (veh.pressure < 1.2 ? ': kar ve kumda daha çok tutunma' : '')); },
  man() { veh.manual = !veh.manual; say(veh.manual ? 'Manuel vites: Q düşür, E yükselt' : 'Otomatik vites'); if (!veh.manual && veh.gear < 1) { veh.gear = 1; veh.mode = 'D'; } }, up() { if (veh.manual) veh.shift(1); }, down() { if (veh.manual) veh.shift(-1); },
  winch() { if (!veh.running) return say('Vinç için motor çalışmalı'); const had = veh.winch, w = veh.attach(); say(had ? 'Vinç halatı çözüldü' : w.veh ? 'Halat araca bağlandı. Freni tut, halat kısalınca geri git' : w.tree ? 'Vinç ağaca bağlandı, halat sarılıyor' : 'Yakında ağaç yok, yer kazığı çakıldı'); },
  hdc() { veh.hdc = !veh.hdc; say(veh.hdc ? 'Yokuş iniş kontrolü açık: gazı bırak, araç kendini tutar' : 'Yokuş iniş kontrolü kapalı'); },
  fix() { if (Math.abs(veh.speed) > 1) return say('Onarım için dur'); if (mis.cur) { if (mis.cur.id === 'yakit') return say('Bu görevde dolum ve onarım yok'); if (save.money < 150) return say('Görevde onarım 150 ₺, paran yetmiyor'); save.money -= 150; keep(); } veh.repair(); if (veh.depth < 1) { veh.running = true; veh.stall = 0; } say('Araç onarıldı, depo dolduruldu' + (mis.cur ? ' (150 ₺)' : '')); },
  wx() { opt.wx = (opt.wx + 1) % 4; setWx(); say(`Hava: ${MODES[opt.wx]}`); },
  rec: recover, season() { changeSeason((opt.season + 1) % 4, opt.time); }, time() { changeSeason(opt.season, (opt.time + 1) % 4); }, mute() { opt.mute = !opt.mute; say(opt.mute ? 'Ses kapalı' : 'Ses açık'); }, menu() { st.playing ? openMenu() : play(); }
};
function setWx() { if (mis.cur?.id !== 'kurtar') wx.mode = opt.wx; store.set('wx', opt.wx); }
const MAP = { KeyF: 'winch', KeyJ: 'hdc', KeyX: 'fix', KeyK: 'wx', KeyC: 'cam', KeyL: 'light', KeyB: 'bar', KeyG: 'low', Digit1: 'cen', Digit2: 'rear', KeyT: 'tc', KeyP: 'psi', KeyM: 'man', KeyE: 'up', KeyQ: 'down', KeyR: 'rec', KeyN: 'season', KeyH: 'time', KeyV: 'mute', Escape: 'menu' };
addEventListener('keydown', e => { if (!veh || e.metaKey || e.ctrlKey) return; if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) && st.playing) e.preventDefault(); if (!e.repeat && MAP[e.code] && (st.playing || (e.code === 'Escape' && window.oyun))) act[MAP[e.code]](); keys[e.code] = true; });
addEventListener('keyup', e => { keys[e.code] = false; }); addEventListener('blur', () => { for (const k in keys) keys[k] = false; for (const k in touch) touch[k] = 0; st.drag = null; });
document.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => { act[b.dataset.act](); b.blur(); }));
document.querySelectorAll('[data-t]').forEach(b => { const f = v => e => { e.preventDefault(); touch[b.dataset.t] = v; b.classList.toggle('on', !!v); }; b.addEventListener('pointerdown', f(1)); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(n, f(0)); });
const view = $('view'); view.addEventListener('pointerdown', e => { st.drag = [e.clientX, e.clientY]; }); addEventListener('pointerup', () => { st.drag = null; });
addEventListener('pointermove', e => { if (!st.drag) return; st.orbit[0] -= (e.clientX - st.drag[0]) * .006; st.orbit[1] = clamp(st.orbit[1] + (e.clientY - st.drag[1]) * .004, -.35, 1.1); st.drag = [e.clientX, e.clientY]; st.orbT = 2.2; });
function readInput(dt) {
  const k = (...a) => a.some(c => keys[c]) ? 1 : 0; let t = Math.max(k('KeyW', 'ArrowUp'), touch.g), b = Math.max(k('KeyS', 'ArrowDown'), touch.b), s = Math.max(k('KeyA', 'ArrowLeft'), touch.l) - Math.max(k('KeyD', 'ArrowRight'), touch.r), h = k('Space'), an = false;
  const gp = navigator.getGamepads ? [...navigator.getGamepads()].find(Boolean) : null; if (gp) { const x = gp.axes[0] || 0; if (Math.abs(x) > .08) { s = -Math.sign(x) * ((Math.abs(x) - .08) / .92) ** 1.4; an = true; } t = Math.max(t, gp.buttons[7]?.value || 0); b = Math.max(b, gp.buttons[6]?.value || 0); h = Math.max(h, gp.buttons[0]?.pressed ? 1 : 0); for (const [i, a] of [[3, 'cam'], [1, 'rec'], [4, 'down'], [5, 'up'], [9, 'menu'], [2, 'winch'], [12, 'low'], [13, 'hdc']]) { const p = gp.buttons[i]?.pressed; if (p && !st['g' + i]) act[a](); st['g' + i] = p; } st.pad = gp; } else st.pad = null;
  if (!st.playing) { t = b = s = 0; h = 1; } const r = an ? 10 : s === 0 || s * inp.steer < 0 ? 5 : 2.4; inp.steer += clamp(s - inp.steer, -r * dt, r * dt); inp.throttle += clamp(t - inp.throttle, -6 * dt, 3.2 * dt); inp.brake += clamp(b - inp.brake, -8 * dt, 4.5 * dt); inp.hand = h;
}

// ---------------- kamera
let camInit = true, camYaw = 0, shake = 0; const cp = new THREE.Vector3(), cq = new THREE.Quaternion(), look = new THREE.Vector3(), cpos = new THREE.Vector3();
function cam(dt, now) {
  const q = new THREE.Quaternion(...veh.q), p = new THREE.Vector3(...veh.p), f = new THREE.Vector3(0, 0, 1).applyQuaternion(q), sp = Math.hypot(veh.v[0], veh.v[2]); st.orbT -= dt; if (st.orbT < 0 && !st.drag && st.playing) { st.orbit[0] *= Math.exp(-dt * 2.5); st.orbit[1] *= Math.exp(-dt * 2.5); }
  shake = Math.max(shake * Math.exp(-dt * 7), clamp(veh.impact / 14, 0, .5)); const r = () => (Math.random() - .5) * shake; let fov = 52; const inside = st.playing && st.cam === 2; car.glass.side = THREE.FrontSide; camera.near = inside ? .06 : .12;
  if (!st.playing) { const a = now * .00009 + 2.45, y = p.y + 1.35; const R = innerWidth < 800 ? 8.6 : 6.9; camera.position.set(p.x + Math.sin(a + st.orbit[0]) * R, y, p.z + Math.cos(a + st.orbit[0]) * R); const g = world.height(camera.position.x, camera.position.z) + .55; camera.position.y = Math.max(camera.position.y + st.orbit[1] * 5, g); const sd = new THREE.Vector3(p.z - camera.position.z, 0, camera.position.x - p.x).normalize(); camera.lookAt(p.x + sd.x * (innerWidth > 800 ? 1.75 : 0), p.y + (innerWidth > 800 ? .25 : -1.1), p.z + sd.z * (innerWidth > 800 ? 1.75 : 0)); fov = 40; camInit = true; }
  else if (st.cam === 2 || st.cam === 3) { const l = st.cam === 2 ? new THREE.Vector3(.38, .83, -.30) : new THREE.Vector3(0, .72, 1.05); const H = st.head ||= { p: [0, 0, 0], v: [0, 0, 0] }, hn = Math.ceil(dt * 240); for (let i = 0; i < hn; i++) for (let a = 0; a < 3; a++) { const tg = -clamp(veh.g[a], -1.6, 1.6) * [.035, .022, .045][a]; H.v[a] += ((tg - H.p[a]) * 330 - H.v[a] * 20) * dt / hn; H.p[a] += H.v[a] * dt / hn; } if (st.cam === 2) { l.x += H.p[0]; l.y += H.p[1]; l.z += H.p[2]; } camera.position.copy(l.applyQuaternion(q).add(p)); cq.setFromEuler(new THREE.Euler(-st.orbit[1] * .8 - (st.cam === 2 ? .15 : .07), Math.PI + st.orbit[0] + veh.steer * .22, 0, 'YXZ')); camera.quaternion.copy(q).multiply(cq); fov = st.cam === 2 ? 70 : 64; }
  else if (st.cam === 4) { const l = new THREE.Vector3(2.25, -.30, 3.1).applyQuaternion(q).add(p); l.y = Math.max(l.y, world.height(l.x, l.z) + .3); if (camInit) cp.copy(l); cp.lerp(l, 1 - Math.exp(-dt * 25)); camera.position.copy(cp); camera.lookAt(look.set(.3, -.25, .4).applyQuaternion(q).add(p)); fov = 50; camInit = false; }
  else {
    const far = st.cam === 1, D = far ? 10.5 : 6.6, H = far ? 3.3 : 2.05; let yaw = Math.atan2(f.x, f.z); if (sp > 3 && veh.speed > 0) { const vy = Math.atan2(veh.v[0], veh.v[2]); yaw += Math.atan2(Math.sin(vy - yaw), Math.cos(vy - yaw)) * .35; }
    if (camInit) { camYaw = yaw; cpos.copy(p); } camYaw += Math.atan2(Math.sin(yaw - camYaw), Math.cos(yaw - camYaw)) * (1 - Math.exp(-dt * 3.6)); cpos.x = p.x; cpos.z = p.z; cpos.y += (p.y - cpos.y) * (1 - Math.exp(-dt * 9)); const a = camYaw + st.orbit[0], e = st.orbit[1], d = D + sp * .035 + clamp(veh.g[2], -.8, .8) * .35; cp.set(cpos.x - Math.sin(a) * d * Math.cos(e), cpos.y + H + d * Math.sin(e) * .8, cpos.z - Math.cos(a) * d * Math.cos(e));
    const g = Math.max(world.height(cp.x, cp.z), world.height((cp.x + p.x) / 2, (cp.z + p.z) / 2) - .5) + .6; if (cp.y < g) cp.y = g; camera.position.copy(cp); look.set(cpos.x + Math.sin(camYaw) * 1.2, cpos.y + .72, cpos.z + Math.cos(camYaw) * 1.2); camera.lookAt(look); fov = 50 + clamp(sp / 40, 0, 1) * 14; camInit = false;
  }
  if (camera.aspect < .8) fov *= 1.25; camera.position.x += r(); camera.position.y += r(); camera.rotateZ(r() * .05); camera.fov += (fov - camera.fov) * Math.min(1, dt * 6 + (camInit ? 1 : 0)); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); U.uCam.value.copy(camera.position); camera.getWorldDirection(U.uCamDir.value);
}

// ---------------- gösterge
let map; const mc = $('map').getContext('2d');
function drawMap() { const s = 512, c = document.createElement('canvas'); c.width = c.height = s; const x = c.getContext('2d'), im = x.createImageData(s, s), S = SEASONS[opt.season], k = N / s; for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) { const g = (j * k | 0) * N + (i * k | 0), h = world.H[g], n = world.nrm, sh = .75 + (n[g * 4] - 128) / 128 * .55 + (n[g * 4 + 1] - 128) / 128 * .35, f = n[g * 4 + 3] / 255; let a = S.snow ? [205, 212, 218] : S.grass2.map((v, q) => Math.sqrt(v * .7 + S.grass[q] * .3) * 215); a = a.map((v, q) => v * (1 - f * .38 * [1, .75, 1][q]) * sh); const rk = world.splat[g * 4 + 2] / 255; a = S.desert ? a.map((v, q) => lerp(lerp([176, 140, 92][q], [214, 176, 118][q], world.splat[g * 4 + 3] / 255), [150, 84, 52][q], rk * .9) * sh) : a.map(v => lerp(v, 135 * sh, rk * .7)); if (h < S.water) a = S.snow ? [168, 196, 208] : [52, 92, 104]; const o = (j * s + i) * 4; im.data.set([...a, 255], o); } x.putImageData(im, 0, 0); x.lineCap = x.lineJoin = 'round'; for (const [w, col] of [[5, 'rgba(30,20,10,.75)'], [2.6, '#f6ead2']]) { x.lineWidth = w; x.strokeStyle = col; for (const t of world.trails) { x.beginPath(); t.forEach((p, i) => { const u = (p[0] + HALF) / CELL / k, v = (p[1] + HALF) / CELL / k; i ? x.lineTo(u, v) : x.moveTo(u, v); }); if (t === world.trails[0]) x.closePath(); x.stroke(); } } map = c; }
function miniMap() { const R = 84, s = 1.15, k = 512 / (N * CELL), yaw = Math.atan2(veh.B[2][0], veh.B[2][2]); mc.setTransform(2, 0, 0, 2, 0, 0); mc.clearRect(0, 0, R * 2, R * 2); mc.save(); mc.beginPath(); mc.arc(R, R, R - 2, 0, 7); mc.clip(); mc.fillStyle = '#333'; mc.fillRect(0, 0, 200, 200); mc.translate(R, R); mc.rotate(yaw + Math.PI); mc.scale(s / k * .30, s / k * .30); mc.translate(-(veh.p[0] + HALF) * k, -(veh.p[2] + HALF) * k); mc.drawImage(map, 0, 0); const ms = mis.cur; if (ms && ms.path.length) { mc.strokeStyle = '#ff5a1f'; mc.lineWidth = 2.6; mc.lineJoin = 'round'; mc.beginPath(); ms.path.forEach((p, i) => { if (i % 4 && i < ms.path.length - 1) return; const u = (p[0] + HALF) * k, v = (p[1] + HALF) * k; i ? mc.lineTo(u, v) : mc.moveTo(u, v); }); mc.stroke(); } const g = (ms ? mis.goal : gates[st.next]) || { x: 1e6, z: 0 }; mc.fillStyle = '#ff5a1f'; mc.beginPath(); mc.arc((g.x + HALF) * k, (g.z + HALF) * k, 3.4, 0, 7); mc.fill(); mc.restore(); mc.fillStyle = '#fff'; mc.strokeStyle = '#1b1712'; mc.lineWidth = 1.5; mc.beginPath(); mc.moveTo(R, R - 8); mc.lineTo(R + 6, R + 7); mc.lineTo(R, R + 3.5); mc.lineTo(R - 6, R + 7); mc.closePath(); mc.fill(); mc.stroke(); }
let hudT = 0; const wEl = [0, 1, 2, 3].map(i => $('w' + i)), sEl = [0, 1, 2, 3].map(i => $('s' + i)), set = (id, t) => { const e = $(id); if (e.textContent !== t) e.textContent = t; };
function hud(dt) {
  if (st.msgT > 0 && (st.msgT -= dt) <= 0) $('msg').classList.remove('on'); hudT -= dt; $('rpm').style.strokeDashoffset = 283 * (1 - .75 * clamp(veh.rpm / 6500, 0, 1)); if (hudT > 0) return; hudT = .07; const km = Math.abs(veh.speed) * 3.6; set('kmh', String(Math.round(km))); set('gear', veh.gear < 0 ? 'R' : (veh.manual ? 'M' : 'D') + veh.gear); $('rpm').classList.toggle('hot', veh.rpm > 5400); set('range', veh.low ? '4L' : '4H');
  for (const [id, v] of [['b-low', veh.low], ['b-cen', veh.lockC || veh.low], ['b-rear', veh.lockR], ['b-tc', veh.tc], ['b-light', st.lights]]) $(id).classList.toggle('on', v); set('psi', veh.pressure.toFixed(1)); $('d-cen').classList.toggle('on', veh.lockC || veh.low); $('d-rear').classList.toggle('on', veh.lockR);
  let cnt = {}; veh.wheels.forEach((w, i) => { const s = clamp((w.slip - .5) / 4, 0, 1); wEl[i].style.fill = !w.contact ? 'transparent' : `color-mix(in srgb,#ff4a14 ${s * 100}%,#efe8da)`; sEl[i].setAttribute('height', 4 + clamp(w.comp / .34, 0, 1) * 26); if (w.contact) cnt[w.surf.type] = (cnt[w.surf.type] || 0) + 1; });
  const ty = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0], S = SEASONS[opt.season]; set('surf', ty ? (S.names[ty] || SURF_NAMES[ty]) : 'Havada'); const c = veh.wheels.filter(w => w.contact); set('grip', c.length ? `tutunma ${(c.reduce((a, w) => a + w.surf.mu, 0) / c.length).toFixed(2).replace('.', ',')}` : ' ');
  const roll = Math.asin(clamp(veh.B[0][1], -1, 1)) * 57.3, pit = Math.asin(clamp(veh.B[2][1], -1, 1)) * 57.3; set('roll', Math.abs(Math.round(roll)) + '°'); set('pitch', Math.round(pit) + '°'); $('rollI').style.transform = `rotate(${roll}deg)`; $('pitchI').style.transform = `rotate(${-pit}deg)`;
  if (!veh.running) say(veh.fuel <= 0 ? 'Yakıt bitti. Durup X ile doldur' : veh.engT > 110 ? 'Motor hararet yaptı. X ile onar' : 'Motor su aldı. R ile yola dön', 1); else if (veh.engT > 116) say('Motor hararet yapıyor, yavaşla', .6); else if (veh.depth > .95) say('Su çok derin, geri çık', .6); else if (veh.B[1][1] < .2 && km < 3) say('Araç devrildi. R ile düzelt', .6); const bT = Math.max(...veh.wheels.map(w => w.T)); for (const [id, t, bad] of [['v-fuel', `${veh.fuel.toFixed(veh.fuel < 10 ? 1 : 0).replace('.', ',')} L`, veh.fuel < (mis.cur?.id === 'yakit' ? .5 : 8)], ['v-eng', `${Math.round(veh.engT)}°`, veh.engT > 112], ['v-brk', `${Math.round(bT / 5) * 5}°`, bT > 400], ['v-dmg', `%${Math.round(veh.damage * 100)}`, veh.damage > .4]]) { set(id, t); $(id).classList.toggle('bad', bad); } $('b-win').classList.toggle('on', !!veh.winch); $('b-hdc').classList.toggle('on', veh.hdc); set('wxn', `${wx.name()}, rüzgâr ${Math.round(wx.speed * 3.6)} km/sa`); miniMap(); if (st.cam === 2) car.drawDash(veh, km);
}

// ---------------- menü
function buildMenu() {
  const sw = opt.map ? ['linear-gradient(#bcd3df,#c9b277 55%,#8f8a4a)', 'linear-gradient(#8fc1e6,#e3b878 50%,#b5673a)', 'linear-gradient(#d8b187,#cf8f52 55%,#8f4c2b)', 'linear-gradient(#a9c6dd,#d9bd92 55%,#9c6a48)'] : ['linear-gradient(#b9d3a0,#6f9a3e 60%,#6b4a2e)', 'linear-gradient(#8fc1e6,#d8c27a 55%,#a88450)', 'linear-gradient(#d9b48c,#c9581c 55%,#6b3516)', 'linear-gradient(#b8cbdc,#eef3f7 55%,#c3d0dc)'], on = v => `aria-pressed="${!!v}"`;
  const card = (d, n, t, r, p) => `<button type="button" class="it" ${d} ${on(p)}><b>${n}</b><em>${r}</em><span>${t}</span></button>`, M = save.money, price = (own, pr, act) => own ? act : M >= pr ? tl(pr) : `${tl(pr)}, yetmiyor`;
  for (const b of document.querySelectorAll('#tabs button')) b.setAttribute('aria-selected', b.dataset.tab === opt.tab); for (const k of ['sur', 'gor', 'gar', 'tus']) $('t-' + k).hidden = k !== opt.tab; $('money').textContent = tl(M); $('go').textContent = mis.cur ? 'Göreve dön' : 'Serbest sür';
  $('maps').innerHTML = MAPS.map((m, i) => card(`data-m="${i}"`, m.name, m.note, '', i === opt.map)).join('');
  $('seasons').innerHTML = SEASONS.map((s, i) => `<button type="button" data-s="${i}" ${on(i === opt.season)}><i style="background:${sw[i]}"></i><b>${s.name}</b><span>${s.note}</span></button>`).join(''); $('times').innerHTML = TIMES.map((t, i) => `<button type="button" data-ti="${i}" ${on(i === opt.time)}>${t.name}</button>`).join(''); $('paints').innerHTML = PAINTS.map((p, i) => `<button type="button" data-p="${i}" ${on(i === opt.paint)} aria-label="${p[0]}" title="${p[0]}" style="--c:#${p[1].toString(16).padStart(6, '0')}"></button>`).join(''); $('wxs').innerHTML = MODES.map((p, i) => `<button type="button" data-w="${i}" ${on(i === opt.wx)}>${opt.map && opt.season && i > 1 ? ['Rüzgârlı', 'Kum fırtınası'][i - 2] : p}</button>`).join(''); $('quals').innerHTML = ['Düşük', 'Orta', 'Yüksek'].map((p, i) => `<button type="button" data-q="${i}" ${on(i === opt.q)}>${p}</button>`).join('');
  $('missions').innerHTML = MISSIONS.map((m, i) => card(`data-g="${i}"`, m.name + (save.lv[i] ? ` <small>seviye ${Math.min(save.lv[i], 5) + 1}</small>` : ''), m.note, tl(Math.round(m.pay * (1 + Math.min(save.lv[i], 5) * .12) / 10) * 10), mis.cur?.i === i)).join('') + (mis.cur ? '<button type="button" class="it" data-quit="1"><b>Görevi bırak</b><em></em><span>Ödeme alınmaz</span></button>' : '');
  $('vehs').innerHTML = VEHICLES.map((v, i) => card(`data-v="${i}"`, v.name, `${v.note}. ${v.C.mass.toLocaleString('tr-TR')} kg`, price(save.own.includes(i), v.price, i === save.veh ? 'Kullanılıyor' : 'Seç'), i === save.veh)).join('');
  $('tires').innerHTML = TIRES.map((v, i) => card(`data-l="${i}"`, v.name, v.note, price(save.tires.includes(i), v.price, i === save.tire ? 'Takılı' : 'Tak'), i === save.tire)).join('');
  $('ups').innerHTML = UPGRADES.map(v => card(`data-u="${v.id}"`, v.name, v.note, price(v.id in save.up, v.price, save.up[v.id] ? 'Takılı' : 'Çıkarıldı'), save.up[v.id])).join('');
}
const pay = (own, pr) => { if (own) return true; if (save.money < pr) { say(`${tl(pr - save.money)} eksik. Görev yap, para kazan`); $('note').textContent = `${tl(pr - save.money)} eksik. Görevlerden para kazanabilirsin.`; return false; } save.money -= pr; snd.beep(980, .2); return true; };
$('menu').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || st.fading) return; const d = b.dataset; $('note').textContent = '';
  if (d.tab) { opt.tab = d.tab; buildMenu(); $('menu').scrollTop = 0; } else if (d.m) setMap(+d.m); else if (d.s) changeSeason(+d.s, opt.time); else if (d.ti) changeSeason(opt.season, +d.ti); else if (d.p) { opt.paint = +d.p; store.set('paint', opt.paint); for (const c of Object.values(cars)) c.setPaint(opt.paint); buildMenu(); } else if (d.w) { opt.wx = +d.w; setWx(); buildMenu(); } else if (d.q) { setQuality(+d.q); buildMenu(); }
  else if (d.g) startMission(+d.g); else if (d.quit) { mis.stop(veh); endMission(null, true); buildMenu(); }
  else if (d.v) { const i = +d.v; if (i !== save.veh && pay(save.own.includes(i), VEHICLES[i].price)) { if (!save.own.includes(i)) save.own.push(i); keep(); setVehicle(i); } }
  else if (d.l) { const i = +d.l; if (pay(save.tires.includes(i), TIRES[i].price)) { if (!save.tires.includes(i)) save.tires.push(i); save.tire = i; keep(); veh.setUp(upNow()); buildMenu(); } }
  else if (d.u) { const u = UPGRADES.find(q => q.id === d.u), own = u.id in save.up; if (pay(own, u.price)) { save.up[u.id] = own ? !save.up[u.id] : true; keep(); veh.setUp(upNow()); veh.fuel = mis.cur?.id === 'yakit' ? veh.fuel : veh.cap; buildMenu(); } }
  else if (b.id === 'go') play();
});
function play(t) { st.playing = true; st.orbit = [0, 0]; $('menu').hidden = true; $('hud').hidden = false; camInit = true; snd.start(); if (!mis.cur) showBest(); say(typeof t === 'string' ? t : mis.cur ? mis.cur.note : 'Turuncu bayrakları izle, kapılardan geç', typeof t === 'string' ? 6 : 4); document.activeElement?.blur(); }
function openMenu() { st.playing = false; st.orbit = [0, 0]; $('menu').hidden = false; $('hud').hidden = true; buildMenu(); }

// ---------------- döngü
let last = 0, fAvg = 16, adapt = 0; const pv = new THREE.Vector3(), pq = new THREE.Quaternion(), npv = new THREE.Vector3(), npq = new THREE.Quaternion(), NO = { lights: true, bar: false, dark: false, dirt: .75 }, fw = new THREE.Vector3();
function frame(now, first) {
  const raw = first ? 16 : now - last; last = now; const dt = clamp(raw / 1000, .001, .05); U.uTime.value += dt; readInput(dt); const n = Math.ceil(dt * 300), h = dt / n;
  wx.update(dt); if (!st.fading) for (let i = 0; i < n; i++) { veh.step(h, inp); mis.step(h, veh); } if (!isFinite(veh.p[0] + veh.q[0] + veh.v[1])) { veh = Object.assign(veh, new Vehicle(world, VEHICLES[save.veh], upNow())); respawnStart(); } veh.basis();
  for (const w of veh.wheels) w.vis = w.vis === undefined ? w.ext : lerp(w.vis, w.ext, 1 - Math.exp(-dt * 45)); cam(dt, now); pv.set(...veh.p); pq.set(...veh.q); car.sync(veh, pq, pv, st); const ended = mis.update(dt, veh, animals); if (ended) endMission(ended); if (mis.npc && mis.npcM) mis.npcM.sync(mis.npc, npq.set(...mis.npc.q), npv.set(...mis.npc.p), NO); animals.update(dt, veh); if (animals.hitMsg) { if (st.playing) say(animals.hitMsg, 3); animals.hitMsg = null; }
  const mh = fx.wheels(veh, dt), S = SEASONS[opt.season]; st.dirt = clamp(st.dirt + mh * dt * .00022 - dt * (wx.rain * .0012 + (veh.depth > .1 ? .05 : 0)), .02, .95); fx.wear(veh, dt); if (veh.treeHit) { fx.shake(veh.treeHit); veh.treeHit = null; if (!opt.mute) snd.puff('bandpass', 2400, 900, .12, .7, .4); } fx.update(dt, pq2(veh.v)); if (car.weather(dt, S.snow ? wx.sev : wx.rain, !!S.snow, veh.running, st.playing && st.cam === 2) && st.playing && !opt.mute) snd.puff('bandpass', st.cam === 2 ? 700 : 1100, 420, st.cam === 2 ? .05 : .012, .34, 1.2); birds.update(pv, dt, !sky.night && wx.sev < .6, !!S.snow); terrain.updateTracks(mis.npc ? [veh, mis.npc] : [veh]); fw.set(0, 0, 1).applyQuaternion(pq); if (!st.playing) fw.set(0, 0, 0); sky.follow(veh.p, fw); terrain.select(camera); flora.update(camera);
  if (st.playing) { mis.cur ? missionHud() : gateLogic(dt); hud(dt); } snd.update(veh, S, st.cam === 2, wx.rain, opt.mute || !st.playing, wx, sky.night); rumble(); veh.impact = 0;
  { const d = U.uSun.value, v = sunP.copy(d).multiplyScalar(1000).add(camera.position), f = camera.getWorldDirection(sunD).dot(d); v.project(camera); composer.grade.uniforms.uS.value.set(v.x * .5 + .5, v.y * .5 + .5, sky.night || f < .25 ? 0 : clamp((f - .25) * 1.8, 0, 1) * (1 - wx.over) * (d.y < .35 ? .55 : .22)); }
  if (st.resize) { st.resize = false; resize(); } // boyut değişince tuval silinir, bu yüzden hep çizimden hemen önce
  renderer.info.reset(); if (opt.q === 0) renderer.render(scene, camera); else { composer.grade.uniforms.uT.value = now % 97; composer.render(); }
  if (!first && raw < 200) { fAvg = lerp(fAvg, raw, .05); if ((adapt += dt) > 2 && document.hasFocus()) { adapt = 0; const s = st.scale; if (fAvg > 20 && s > .55) { st.scale = Math.max(.55, s * .87); if (st.raised) st.capped = true; } else if (fAvg < 17.4 && s < 1 && !st.capped) { st.scale = Math.min(1, s * 1.07); st.raised = true; } if (s !== st.scale) st.resize = true; } }
}
const S0 = s => !!s.snow; const sunP = new THREE.Vector3(), sunD = new THREE.Vector3();
function rumble() { const a = st.pad?.vibrationActuator; if (!a?.playEffect || !st.playing || performance.now() < (st.rT || 0)) return; let sl = 0; for (const w of veh.wheels) if (w.contact) sl = Math.max(sl, w.slip); const big = clamp(veh.impact / 6, 0, 1), s = clamp(sl / 12, 0, .5) + clamp(Math.abs(veh.speed) / 60, 0, .15); if (big + s < .06) return; st.rT = performance.now() + 90; a.playEffect('dual-rumble', { duration: 110, strongMagnitude: clamp(big + s * .3, 0, 1), weakMagnitude: clamp(s, 0, 1) }).catch(() => 0); }
const _pq2 = new THREE.Vector3(), pq2 = v => _pq2.set(...v);
function loop(now) { requestAnimationFrame(loop); if (document.hidden || st.hold) { last = now; return; } frame(now, false); } void smooth;
boot().catch(e => { console.error(e); $('loadmsg').textContent = 'Oyun açılamadı: bu tarayıcıda WebGL 2 gerekli. (' + e.message + ')'; });
