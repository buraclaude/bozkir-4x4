// Mevsimler: hem görünüş hem de zemin fiziği buradan gelir.
// Zemin: mu tutunma, kp en iyi tutunmanın olduğu kayma, C eğri (1'e yakın = kayınca tutunma az düşer),
// crr yuvarlanma direnci, sink gömülme (m)
const S = (mu, kp, C, crr, sink) => ({ mu, kp, C, crr, sink });
export const SURF_NAMES = { grass: 'Çimen', trail: 'Toprak yol', mud: 'Çamur', rock: 'Kaya', sand: 'Kum', ice: 'Buz', snow: 'Kar' };
export const SEASONS = [
  {
    id: 'ilkbahar', name: 'İlkbahar', note: 'Yağmur, çamur ve kabarmış dere', temp: 12,
    surf: { grass: S(.50, .16, 1.35, .045, .02), trail: S(.58, .15, 1.35, .035, .015), mud: S(.36, .30, 1.12, .13, .105), rock: S(.72, .10, 1.5, .016, 0), sand: S(.50, .25, 1.15, .09, .04) },
    names: { grass: 'Islak çimen', trail: 'Islak toprak' },
    water: .28, snow: 0, wet: .75, leaves: 0, rain: .55, snowfall: 0, fallLeaves: 0, petals: .5,
    grass: [.24, .40, .085], grass2: [.40, .52, .14], grassH: .8, flowers: .16,
    foliage: [[.36, .56, .13], [.45, .62, .18], [.30, .50, .12], [.92, .70, .76]], leafOn: 1,
    cloud: .68, haze: .00105, sunMul: .72, skyTint: [.92, .97, 1.04], dust: 0, mudCol: [.115, .075, .045]
  },
  {
    id: 'yaz', name: 'Yaz', note: 'Kuru zemin, toz ve sıcak hava', temp: 31,
    surf: { grass: S(.68, .13, 1.4, .03, .008), trail: S(.72, .14, 1.3, .026, .005), mud: S(.52, .22, 1.2, .07, .03), rock: S(.92, .09, 1.5, .014, 0), sand: S(.54, .25, 1.15, .10, .06) },
    names: { grass: 'Kuru çimen', mud: 'Nemli toprak' },
    water: -.12, snow: 0, wet: .0, leaves: 0, rain: 0, snowfall: 0, fallLeaves: 0, petals: .12,
    grass: [.29, .33, .095], grass2: [.50, .44, .18], grassH: 1, flowers: .04,
    foliage: [[.20, .29, .07], [.25, .33, .085], [.17, .26, .07], [.29, .35, .09]], leafOn: 1,
    cloud: .36, haze: .00062, sunMul: 1, skyTint: [1, 1, 1], dust: 1, mudCol: [.20, .135, .08]
  },
  {
    id: 'sonbahar', name: 'Sonbahar', note: 'Sis, kaygan yaprak örtüsü', temp: 8,
    surf: { grass: S(.46, .17, 1.35, .045, .015), trail: S(.56, .15, 1.35, .036, .012), mud: S(.36, .30, 1.12, .12, .095), rock: S(.66, .10, 1.5, .017, 0), sand: S(.52, .25, 1.15, .09, .04) },
    names: { grass: 'Islak yaprak', trail: 'Nemli toprak' },
    water: .08, snow: 0, wet: .45, leaves: 1, rain: 0, snowfall: 0, fallLeaves: 1, petals: 0,
    grass: [.38, .33, .11], grass2: [.58, .42, .17], grassH: .75, flowers: 0,
    foliage: [[.78, .34, .05], [.82, .52, .07], [.62, .17, .05], [.72, .60, .12]], leafOn: .85,
    cloud: .55, haze: .0021, sunMul: .85, skyTint: [1.05, .99, .93], dust: .12, mudCol: [.12, .08, .05]
  },
  {
    id: 'kis', name: 'Kış', note: 'Derin kar, donmuş göl', temp: -9,
    surf: { grass: S(.34, .22, 1.15, .078, .15), trail: S(.37, .16, 1.25, .04, .045), mud: S(.36, .20, 1.15, .06, .04), rock: S(.42, .14, 1.35, .03, .02), sand: S(.36, .2, 1.15, .07, .05) },
    names: { grass: 'Derin kar', trail: 'Sıkışmış kar', mud: 'Donmuş çamur', rock: 'Karlı kaya', sand: 'Kar' },
    ice: S(.13, .07, 1.5, .012, 0),
    water: 0, snow: 1, wet: 0, leaves: 0, rain: 0, snowfall: .7, fallLeaves: 0, petals: 0,
    grass: [.42, .36, .24], grass2: [.62, .55, .40], grassH: .55, flowers: 0,
    foliage: [[.3, .3, .2], [.3, .3, .2], [.3, .3, .2], [.3, .3, .2]], leafOn: 0,
    cloud: .5, haze: .0014, sunMul: .9, skyTint: [1.04, 1, .97], dust: 0, mudCol: [.34, .32, .31]
  }
];
export const TIMES = [
  { name: 'Sabah', elev: 17, azim: 62 }, { name: 'Öğle', elev: 50, azim: 130 },
  { name: 'Gün batımı', elev: 7, azim: 236 }, { name: 'Gece', elev: -14, azim: 290 }
];

// Çöl haritası: aynı dört mevsim, farklı zemin ve hava. Yağış yerine kum fırtınası çıkar, baharda kısa sağanak olur.
const dry = (i, o) => ({
  ...SEASONS[i], desert: 1, ice: undefined, water: -.2, snow: 0, wet: 0, leaves: 0, rain: 0, snowfall: 0, fallLeaves: 0, petals: 0, flowers: 0, grassH: .6, leafOn: 1, dust: 1.2, cloud: .2, haze: .00075, sunMul: 1, skyTint: [1.04, 1, .95],
  surf: { grass: S(.70, .13, 1.4, .028, .008), trail: S(.64, .15, 1.3, .034, .02), mud: S(.46, .24, 1.15, .08, .05), rock: S(.95, .09, 1.5, .014, 0), sand: S(.52, .26, 1.15, .085, .085) },
  names: { grass: 'Taşlı düzlük', trail: 'Kumlu yol', sand: 'Kumul', rock: 'Kumtaşı', mud: 'Nemli kum' },
  grass: [.40, .32, .15], grass2: [.54, .42, .22], foliage: [[.28, .30, .12], [.34, .33, .15], [.24, .28, .11], [.38, .34, .18]], mudCol: [.40, .25, .14], ...o
});
export const DESERT = [
  dry(0, { temp: 22, note: 'Kısa sağanak, açan çiçekler', flowers: .12, grass: [.30, .34, .13], grass2: [.46, .42, .18], cloud: .34 }),
  dry(1, { temp: 43, note: 'Kavurucu sıcak, yumuşak kum', haze: .0010 }),
  dry(2, { temp: 27, note: 'Kum fırtınası mevsimi', haze: .0013, cloud: .3 }),
  dry(3, { temp: 8, note: 'Serin hava, sıkı kum', haze: .0006, dust: .7, surf: { grass: S(.70, .13, 1.4, .026, .006), trail: S(.66, .15, 1.3, .030, .012), mud: S(.44, .24, 1.15, .08, .05), rock: S(.90, .09, 1.5, .014, 0), sand: S(.56, .24, 1.2, .070, .055) } })
];
