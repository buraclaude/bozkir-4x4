// Değişken hava: yağış şiddeti, rüzgâr ve hamleler, bulut gölgesi, zeminin ıslanıp kuruması, şimşek.
// Şiddet mevsimin kendi değerinden başlar; görüntüyü, zemin tutunmasını ve sesi birlikte sürer.
import * as THREE from 'three';
import { U } from './terrain.js';
import { clamp, lerp, noise } from './util.js';
export const MODES = ['Değişken', 'Açık', 'Yağışlı', 'Fırtına'];
const AUTO = [n => .55 + n * .9, n => n * 1.9 - .55, n => n * 1.5 - .1, n => .7 + n * .9];
export class Weather {
  constructor(world, sky, fx, scene) {
    Object.assign(this, { world, sky, fx, scene, mode: 0, sev: 0, wet: 0, t: 0, flash: 0, next: 9, wind: [1.6, .9], speed: 2, calm: matchMedia('(prefers-reduced-motion: reduce)').matches });
    this.z0 = new THREE.Color(); this.f0 = new THREE.Color(); this.s0 = new THREE.Color(); this.c = new THREE.Color();
  }
  // sky.set sonrasında çağrılır: ışığın temel değerlerini saklar
  begin(season, i) {
    this.s = season; this.i = i; this.base = season.rain || season.snowfall || 0; this.snow = !!season.snow; this.sand = !!season.desert && i > 0; this.t = 0; this.seed = 11 + i * 31; this.wet = 0; this.flash = 0;
    this.z0.copy(U.uZen.value); this.f0.copy(U.uFogCol.value); this.s0.copy(U.uSunCol.value); this.h0 = U.uHaze.value; this.i0 = this.sky.sun.intensity; this.e0 = this.scene.environmentIntensity; this.w0 = U.uWind.value;
    this.sev = this.mode ? this.target() : this.base; if (!this.snow && !this.sand && this.sev > this.base) this.wet = this.sev; this.update(0);
  }
  target() {
    if (this.mode) return [0, 0, .6, 1][this.mode];
    const n = noise(this.t / 95 + this.seed, 3) + .6 * noise(this.t / 41 + this.seed, 7), start = clamp(this.t / 45, 0, 1);
    return clamp(lerp(this.base, (this.s.desert ? n * 1.6 - (this.i === 0 ? .55 : this.i === 2 ? .15 : .45) : AUTO[this.i](n)), start), 0, 1);
  }
  update(dt) {
    const { s, base, snow } = this; this.t += dt; this.sev += (this.target() - this.sev) * (1 - Math.exp(-dt / 8)); const v = this.sev < .015 ? 0 : this.sev;
    const over = clamp((v - base) / (1 - base), 0, 1), clr = base ? clamp((base - v) / base, 0, 1) : 0; this.over = over;
    // ıslanma hızlı, kuruma yavaş
    if (!snow && !this.sand) { const w = over; this.wet += (w - this.wet) * (1 - Math.exp(-dt / (w > this.wet ? 14 : 60))); } else this.wet = 0;
    this.world.wetK = this.wet; this.world.fresh = snow ? over : 0; U.uWet.value = snow ? 0 : lerp(s.wet * (1 - clr * .3), 1, this.wet);
    const g = .72 + .9 * Math.max(0, noise(this.t * .31, 5.3)) + .3 * noise(this.t * 1.3, 2.7), m = (1.8 + v * (this.sand ? 14 : snow ? 9 : 10)) * g, a = .5 + noise(this.t / 60, 9.1) * .9; this.speed = Math.max(.4, m);
    this.wind[0] = Math.cos(a) * this.speed; this.wind[1] = Math.sin(a) * this.speed; this.world.wind = this.wind; U.uWindV.value.set(this.wind[0], 0, this.wind[1]); U.uWOff.value.addScaledVector(U.uWindV.value, dt); U.uWind.value = this.w0 * lerp(1, 2.3, clamp((this.speed - 4) / 12, 0, 1));
    // gökyüzü ve ışık
    const cloud = lerp(lerp(s.cloud, .97, over), .24, clr); this.sky.u.uCloud.value = cloud; const sun = lerp(1, .20, over) * lerp(1, 1.22, clr), dim = lerp(1, .62, over);
    const grey = (o, b, k) => { const l = b.r * .3 + b.g * .55 + b.b * .15; o.copy(b).lerp(this.c.setRGB(l * .97, l, l * 1.04), k * over).multiplyScalar(dim); };
    grey(U.uZen.value, this.z0, .75); grey(U.uFogCol.value, this.f0, .8); if (this.sand && over > 0) for (const [o, k] of [[U.uZen.value, .8], [U.uFogCol.value, .9]]) { const l = o.r * .3 + o.g * .55 + o.b * .15; o.lerp(this.c.setRGB(l * 1.42, l * 1.0, l * .62), k * over); } U.uSunCol.value.copy(this.s0).multiplyScalar(sun); this.sky.sun.intensity = this.i0 * sun; U.uHaze.value = this.h0 * (1 + over * (this.sand ? 13 : snow ? 5.5 : 2.4)) * lerp(1, .6, clr);
    U.uCS.value.set(this.sky.night ? 0 : .72 * (1 - over) * clamp((cloud - .15) * 3, 0, 1), lerp(.66, .40, cloud), 0); U.uCSO.value.addScaledVector(U.uWindV.value, dt * 1.6);
    // şimşek: hafif hareket tercih edilirse parlamaz, yalnızca gürler
    if (!snow && !this.sand && v > .78) { this.next -= dt; if (this.next <= 0) { const d = .4 + Math.random() * 3.6; this.next = 8 + Math.random() * 16; this.bolt = { t: 0, k: 1 / (1 + d * .5) }; this.thunder?.(d * 1.6, 1 / (1 + d * .6)); } }
    this.flash = 0; if (this.bolt) { const b = this.bolt; b.t += dt; this.flash = this.calm ? 0 : b.k * (Math.exp(-b.t * 13) + .7 * Math.exp(-(((b.t - .19) / .05) ** 2)) + .25 * Math.exp(-b.t * 3)); if (b.t > 1.6) this.bolt = null; }
    if (this.flash > .002) { const f = this.flash * (this.sky.night ? .22 : .30); this.c.setRGB(f * .85, f * .92, f * 1.1); U.uZen.value.add(this.c); U.uFogCol.value.add(this.c); }
    this.scene.environmentIntensity = this.e0 * lerp(1, .66, over) * lerp(1, 1.08, clr) + this.flash * (this.sky.night ? 9 : .9);
    const wet = snow || this.sand ? 0 : v; this.rain = wet; this.fx.precip(wet, snow || this.sand ? v : 0, this.sand); U.uRain.value = wet;
  }
  name() { const v = this.sev; return v < .04 ? (this.s.cloud > .5 && !this.mode ? 'Parçalı bulutlu' : 'Açık') : this.sand ? (v < .4 ? 'Tozlu rüzgâr' : v < .78 ? 'Kum savruluyor' : 'Kum fırtınası') : this.snow ? (v < .4 ? 'Hafif kar' : v < .82 ? 'Kar yağışlı' : 'Tipi') : v < .4 ? 'Çiseliyor' : v < .78 ? 'Yağmurlu' : 'Fırtına'; }
}
