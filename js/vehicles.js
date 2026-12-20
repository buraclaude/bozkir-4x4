// Araçlar ve yükseltmeler. dr: gövdenin arka bölümünün SUV'a göre kayması (m)
export const VEHICLES = [
  { id: 'suv', name: 'Bozkır SUV', price: 0, dr: 0, note: 'Dengeli, dört kapılı, her işe uygun',
    C: { mass: 2250, cg: .72, R: .41, track: .81, zf: 1.40, zr: -1.50, travel: .34, mountY: -.14, bodyZ: -.05, I: [3500, 3900, 1150], kf: 1, kr: 1, tq: 1, front: 2.36, rear: -2.33, tank: 80 } },
  { id: 'kisa', name: 'Keçi', price: 4000, dr: .5, note: 'Kısa ve hafif: çabuk döner, dik yerde rahat, yüksek hızda oynak',
    C: { mass: 1550, cg: .70, R: .41, track: .81, zf: 1.12, zr: -1.28, travel: .34, mountY: -.14, bodyZ: -.33, I: [1750, 2000, 800], kf: .70, kr: .67, tq: .72, front: 2.08, rear: -2.11, tank: 55 } },
  { id: 'pikap', name: 'Katır', price: 6500, dr: -.55, note: 'Uzun ve güçlü pikap: yükü sarsmaz, dar yerde zor döner',
    C: { mass: 2480, cg: .72, R: .41, track: .81, zf: 1.60, zr: -1.85, travel: .36, mountY: -.14, bodyZ: .15, I: [4900, 5300, 1250], kf: 1.10, kr: 1.02, tq: 1.14, front: 2.56, rear: -2.68, tank: 100 } }
];
// Lastik: zemin türüne göre tutunma çarpanı, yuvarlanma ve gömülme
export const TIRES = [
  { id: 'at', name: 'Arazi lastiği', price: 0, note: 'Her zeminde orta karar', mu: {}, sink: 1 },
  { id: 'mt', name: 'Çamur lastiği', price: 900, note: 'Çamurda +%26, kayada biraz zayıf', mu: { mud: 1.26, grass: 1.08, snow: 1.08, rock: .94, trail: .98 }, sink: .9 },
  { id: 'kar', name: 'Kar lastiği', price: 900, note: 'Karda +%28, buzda +%70', mu: { snow: 1.28, ice: 1.7, mud: .96, rock: .93, sand: .97 }, sink: .92 },
  { id: 'kum', name: 'Kum lastiği', price: 900, note: 'Kumda +%24, daha az gömülür', mu: { sand: 1.24, mud: .9, snow: .95 }, sink: .6 }
];
export const UPGRADES = [
  { id: 'lift', name: 'Yüksek süspansiyon', price: 1200, note: 'Altı 6 cm yükselir, devrilme riski artar' },
  { id: 'winch', name: 'Güçlü vinç', price: 1100, note: 'Daha hızlı sarar, %45 fazla çeker' },
  { id: 'guard', name: 'Koruma demiri', price: 800, note: 'Çarpma hasarını yarıya indirir' },
  { id: 'eng', name: 'Motor yazılımı', price: 1500, note: '%18 fazla tork, biraz fazla yakıt' },
  { id: 'tank', name: 'Yedek depo', price: 600, note: 'Yakıt kapasitesi 40 L artar' }
];
