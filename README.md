# Bozkır 4x4

Tarayıcıda çalışan 3D arazi sürüş oyunu. three.js ile yapıldı; araçlar, arazi, dokular ve sesler kodla üretilir.

- İki harita: dağ ve orman, çöl ve kanyon
- Dört mevsim, değişken hava, fırtına, tipi ve kum fırtınası
- Üç araç: SUV, kısa arazi aracı, pikap
- Dört görev, garaj ve yükseltmeler; hepsi ücretsiz
- Çamur, kar ve kumda çöken zemin; ayrı süspansiyonlar, diferansiyel kilitleri, vinç, hasar

## Çalıştırma

Derleme adımı yok. Klasörü bir yerel sunucuyla aç:

```bash
python3 -m http.server 8000
```

Sonra tarayıcıda `http://localhost:8000` adresine git. WebGL 2 ve internet bağlantısı gerekir (three.js CDN'den yüklenir).

## Tuşlar

W A S D sürüş, Boşluk el freni, C kamera, F vinç, G 4L, R kurtar, X onar, Esc menü. Tam liste oyunun Tuşlar sekmesinde.
