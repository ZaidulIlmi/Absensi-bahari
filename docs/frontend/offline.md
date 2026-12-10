# Offline (PWA, IndexedDB, sinkronisasi)

Absen masuk guru tetap bisa dilakukan saat internet sekolah mati (F-11; SB9-F-01, SB9-F-02, SB9-F-07, SB9-NF-05, SB9-NF-06, SB9-NF-07). Keputusan rinci: `docs/decisions.md` D-45.

## Ringkasan alur

```
Saat online (Beranda guru dibuka)                 Saat tanpa internet                     Saat online lagi
──────────────────────────────────                 ───────────────────                     ────────────────
1. Kirim antrean lama (API-30)                     S03: lokasi (GPS) + foto 1 kali         Event "online" → kirim antrean
2. Paket offline (API-31) bila perlu               Wajah dicek di HP (ONNX, model sama)    Server cek ulang penuh (API-30)
3. Model ONNX ke Cache Storage (cek SHA-256)       Lolos → antrean IndexedDB, pesan kuning Hasil di Beranda: hijau/merah
4. Panaskan mesin wajah (wasm + model di memori)   Gagal → pesan merah, tidak disimpan
```

## Service worker (vite-plugin-pwa / Workbox)

- `vite.config.ts` → `VitePWA({ registerType: 'autoUpdate', injectRegister: 'script' })`, mode `generateSW`.
- **Precache**: semua `js, mjs, css, html, png, svg, ico, wasm` hasil build, termasuk `ort/ort-wasm-simd-threaded.wasm` (11 MB) dan `.mjs`-nya. Batas file 16 MB.
- **Navigasi** tanpa internet dilayani `index.html` (SPA), kecuali `/api/`, `/models/`, `/ort/`.
- Pembaruan aplikasi otomatis (`autoUpdate`); cache versi lama dibersihkan.
- Tes: `e2e/offline.spec.ts` → "PWA: halaman masuk tetap terbuka tanpa internet" (muat ulang dalam mode offline).

## Model ONNX dan wasm

| Berkas | URL | Disimpan di | Catatan |
|---|---|---|---|
| YuNet, SFace, MiniFASNetV2 (±40,7 MB) | `/models/<file>.onnx` | Cache Storage `sb9-models` | Diunduh sekali; **SHA-256 dicek** terhadap daftar dari API-31 (sama dengan `ml/src/sb9_ml/assets.py`) sebelum disimpan |
| onnxruntime-web wasm | `/ort/ort-wasm-simd-threaded.{wasm,mjs}` | precache service worker | `ort.env.wasm.numThreads = 1` (tanpa SharedArrayBuffer) |

Pengembangan dan `vite preview`: plugin `sb9-offline-assets` menyajikan `/models/` dari `ml/models` (atau `SB9_ML_MODELS_DIR`) dan `/ort/` dari `node_modules`. Produksi: Nginx (lihat `docs/backend/deployment.md`).

## IndexedDB (Dexie, database `sb9-offline`)

| Tabel | Kunci | Isi |
|---|---|---|
| `pack` | `id = 'current'` | Paket offline: `teacherId`, `userId`, `generatedAt`, `expiresAt`, **`key` = CryptoKey AES-GCM yang tidak bisa diekspor**, `samples` (embedding masih terenkripsi), `nonces` (7 hari), `settings` (titik, radius, akurasi, jam, ambang, zona waktu, batas umur), `models` |
| `queue` | `client_event_id` (indeks `date`) | Absen yang menunggu dikirim: `nonce`, `captured_at` (jam HP), koordinat, `accuracy_m`, **embedding 128 angka**, `liveness`, `device_info`, `date` sekolah |
| `notices` | `client_event_id` (indeks `at`) | Hasil sinkronisasi terakhir (diterima/ganda/ditolak + pesan) untuk Beranda |

- Embedding terdaftar hanya dibuka di memori saat mencocokkan wajah (`decryptSamples`), dengan data terkait `teacher:<id>`.
- Foto tidak pernah disimpan; yang masuk antrean hanya embedding dan skor (SB9-NF-05).
- **Dihapus saat "Keluar"** (`clearOfflineData`, setelah mencoba mengirim antrean). Sesi yang habis **tidak** menghapus data offline, agar guru tetap bisa absen tanpa internet dari S01 (`/absen-offline`). Bila akun lain masuk di HP yang sama, data offline akun sebelumnya dihapus.

## Paket offline (API-31)

- Diperbarui saat Beranda guru dibuka dan online, bila belum ada, dibuat hari sebelumnya (zona sekolah), atau tersisa < 2 hari. Juga saat event `online`.
- Berlaku 7 hari dan berisi 7 nonce (satu per tanggal sekolah). Unduh ulang memakai nonce yang sama (belum terpakai) dan kunci paket baru.

## Absen tanpa internet (S03 dan `/absen-offline`)

`src/pages/OfflineCheckIn.tsx`:
1. Diblok bila: tidak ada paket; paket kedaluwarsa; sudah ada absen offline hari ini di antrean; di luar jam absen (jam HP, zona sekolah); tidak ada nonce untuk hari ini.
2. Lokasi: sama dengan online (`checkinLocation.tsx`, akurasi dan radius dari paket).
3. Foto (kamera otomatis, 1 foto) → `dataUrlToRgb` → `FaceEngine.verify` (src/ml/engine.ts: deteksi YuNet, liveness MiniFASNetV2 ≥ ambang, kemiripan SFace tertinggi ≥ ambang).
4. Lolos → `enqueue` → pesan **kuning** "Tersimpan di HP pukul 06.45 WIB. Absen akan dikirim otomatis saat ada internet."; gagal → pesan merah (pesan C200 yang sama dengan server), tidak disimpan.
5. S03 tetap di mode tanpa internet setelah absen tersimpan, walau koneksi kembali.

Kapan memakai mode ini: `navigator.onLine === false`, atau server tidak terjangkau saat membuka S03 (tombol "Absen tanpa internet").

## Sinkronisasi (API-30)

`src/offline/queue.ts` → `syncQueue`:
- Dikirim per 20 kejadian, saat online: Beranda dibuka, event `online`, tiap 60 detik selama ada antrean, dan setelah absen offline bila ternyata online.
- Kejadian dihapus dari antrean setelah server menjawab: `accepted`/`duplicate` (hijau di Beranda) atau `rejected` (merah dengan alasan, mis. di luar radius, > 24 jam, nonce bekas). Bila jaringan gagal, antrean tetap.
- Server mengecek ulang semuanya dan menghitung status dari `captured_at` (lihat `docs/backend/api.md` API-30).

## Kesamaan HP dan server

- Pipeline browser (`src/ml/image.ts` meniru Pillow, `src/ml/engine.ts` meniru `engine.py`) diuji pada piksel foto uji yang sama dengan Python (`src/ml/engine.test.ts`): kotak/titik selisih < 1 px, liveness < 0,01, cosine embedding ≥ 0,999.
- Model per model: `src/ml/parity.test.ts` (selisih ≤ 3×10⁻⁶).

## Keterbatasan

- Sesi login 8 jam (D-28): absen offline setelah sesi habis lewat `/absen-offline`; pengiriman menunggu guru masuk lagi saat online.
- Klien yang dimodifikasi bisa mengirim embedding/skor palsu. Mitigasi di server: nonce sekali pakai per hari, embedding yang sama persis dengan sampel terdaftar ditolak (`embedding_replayed`), cek radius/umur/jam, dan semua kejadian tercatat dengan `source = offline` (D-45).
- Ukuran unduhan pertama ±52 MB (model 40,7 MB + wasm 11 MB).
