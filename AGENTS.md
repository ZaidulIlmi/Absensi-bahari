# AGENTS.md — Aturan Kerja Agent

Proyek: **Sistem Informasi Kehadiran Terintegrasi SD Bahari Muhammadiyah 9**
(presensi guru: GPS + wajah, bisa tanpa internet lalu disinkronkan; presensi siswa: pindai kartu barcode/QR oleh guru)

Sumber kebenaran:
- `C200_Kelompok1` (Spesifikasi Produk): kode SB9-F-xx, SB9-NF-xx, SB9-C-xx, SB9-D-xx, SDBM-UI-xx
- `Template_C300_Sederhana kelompok 1` (Perancangan Produk): arsitektur, tabel database, API, layar S01–S08
- `BUILD_PLAN.md`: daftar fitur yang dibangun, urutan, dan tumpukan teknologi

Jika kode, C300, dan C200 saling bertentangan, ikuti C200 dan keputusan di `BUILD_PLAN.md` bagian D, lalu catat di `docs/decisions.md`.

---

## 1. Struktur repo: backend, frontend, dan ML terpisah

```
/backend        FastAPI, database, API, laporan (Python)
/frontend       React + Vite + TypeScript, PWA, tampilan (TypeScript)
/ml             model wajah: deteksi, liveness, embedding, evaluasi (Python + ONNX)
/docs
  /backend      dokumentasi backend
  /frontend     dokumentasi frontend
  /ml           dokumentasi ML
  decisions.md      keputusan teknis (bersama)
  traceability.md   kode spesifikasi → BE / FE / ML / tes (bersama)
README.md       cara setup ketiga bagian
```

Setiap bagian punya dependensi, tes, dan `README.md` sendiri. Backend memakai paket `ml` hanya lewat antarmuka yang ditulis di `docs/ml/interface.md`. Frontend memakai backend hanya lewat API yang ditulis di `docs/backend/api.md`.

---

## 2. Aturan wajib: setiap pembuatan harus ada dokumentasinya

Satu fitur **belum selesai** sebelum dokumentasinya dibuat atau diperbarui di commit yang sama dengan kodenya. Dokumentasi dipisah per bagian:

### docs/backend/
| File | Isi |
|---|---|
| `CHANGELOG.md` | Satu entri per fitur: tanggal, ID fitur, ringkasan perubahan backend |
| `tasks/F-xx-<nama>.md` | Laporan fitur bagian backend (template bagian 3) |
| `api.md` | Setiap endpoint: ID API, method, path, peran, request, response, kode error, kode spesifikasi |
| `database.md` | Tabel, kolom, tipe, constraint, indeks, nama file migrasi, kode spesifikasi |
| `security.md` | Autentikasi, hak akses per peran, enkripsi, log audit |
| `deployment.md` | Setup server, `.env`, backup, cara pindah server |

### docs/frontend/
| File | Isi |
|---|---|
| `CHANGELOG.md` | Satu entri per fitur: perubahan frontend |
| `tasks/F-xx-<nama>.md` | Laporan fitur bagian frontend |
| `screens.md` | Setiap layar (S01–S08 dan layar tambahan): tujuan, peran, komponen, endpoint yang dipanggil, tangkapan layar terang dan gelap |
| `design-system.md` | Warna, tipografi, ukuran tombol, komponen, aturan mode gelap (bagian 5) |
| `offline.md` | Service worker, penyimpanan IndexedDB, alur sinkronisasi |

### docs/ml/
| File | Isi |
|---|---|
| `CHANGELOG.md` | Satu entri per perubahan model atau kode ML |
| `tasks/F-xx-<nama>.md` | Laporan fitur bagian ML |
| `models.md` | Nama model, sumber, versi, lisensi, ukuran, hash file ONNX, pra-pemrosesan (ukuran input, normalisasi) |
| `evaluation.md` | Data uji, cara uji, hasil: waktu proses, tingkat lolos palsu liveness, akurasi pencocokan, ambang yang dipakai |
| `interface.md` | Fungsi yang dipakai backend dan frontend (input, output, error) |

### Dokumen bersama
- `docs/traceability.md`: diperbarui setiap fitur untuk kode spesifikasi yang disentuh (bagian BE, FE, ML, ID tes, hasil).
- `docs/decisions.md`: setiap keputusan teknis atau penyimpangan dari C300/C200.
- `README.md`: jika cara instal atau menjalankan berubah.

Di dalam kode: setiap endpoint, fungsi publik, komponen layar, dan fungsi ML diberi komentar singkat yang menyebut kode spesifikasinya, misalnya `# SB9-F-01: validasi radius sekolah`.

---

## 3. Template laporan fitur (`docs/<bagian>/tasks/F-xx-<nama>.md`)

```markdown
# F-xx — <Nama fitur> (<Backend | Frontend | ML>)

- Tanggal: YYYY-MM-DD
- Status: Selesai / Sebagian (sebutkan yang belum)
- Kode spesifikasi: SB9-F-xx, ...
- Referensi C300: (mis. 3.2 tabel students, API-15..19, layar S06)

## Tes yang ditulis lebih dulu
Daftar tes (nama file dan kasus) yang dibuat sebelum kode, dan hasilnya saat pertama dijalankan (harus gagal).

## Yang dibangun
## File yang dibuat / diubah
## Perubahan database / API / model
(tulis "Tidak ada" jika tidak ada)

## Cara menjalankan dan mencoba
## Hasil pengujian
- Tes otomatis: X lulus, Y gagal, cakupan Z%
- Uji terhadap target C200: (mis. SB9-NF-02 rata-rata 1,8 detik dari 20 percobaan; target ≤ 3 detik)

## Keputusan dan penyimpangan
## Masalah yang diketahui / pekerjaan lanjutan
```

---

## 4. Cara kerja: tes dulu, satu fitur sampai selesai

1. **Kerjakan satu fitur saja dalam satu waktu**, sesuai urutan di `BUILD_PLAN.md`. Jangan mulai fitur berikutnya sebelum fitur ini selesai: tes lulus, dokumentasi ketiga bagian (yang tersentuh) lengkap, dan sudah di-commit.
2. **Tulis tes lebih dulu** untuk semua kriteria selesai fitur itu, di setiap bagian yang tersentuh:
   - ML: `ml/tests/` (pytest) — mis. dua wajah ditolak, foto cetak ditolak, waktu proses.
   - Backend: `backend/tests/` (pytest + httpx) — endpoint, hak akses, aturan bisnis.
   - Frontend: `frontend/src/**/*.test.tsx` (Vitest) dan `frontend/e2e/` (Playwright) — alur layar.
   Jalankan dan pastikan tes itu **gagal** dulu, catat di laporan fitur.
3. Bangun kodenya dengan urutan **ML → Backend → Frontend** (lewati bagian yang tidak tersentuh) sampai semua tes lulus.
4. Jalankan seluruh tes ketiga bagian; tes fitur lama tidak boleh rusak.
5. Tulis dokumentasi (bagian 2).
6. Commit per bagian dengan pesan `F-xx [BE|FE|ML]: <ringkasan>`, lalu centang fitur di `BUILD_PLAN.md`.

---

## 5. Warna dan tema (mengikuti logo SD Bahari Muhammadiyah 9)

Logo sekolah didominasi **biru laut**, aksen **pink/merah muda** pada tulisan "SD BAHARI", dan **putih**. Tampilan wajib memakai tiga warna ini dan menyediakan **mode terang dan mode gelap**. Simpan logo di `frontend/src/assets/logo-sd-bahari.png` dan tampilkan di S01 (halaman masuk) dan header.

Semua warna ditulis sebagai token (CSS variable / Tailwind theme), tidak boleh ada kode warna langsung di komponen. Semua pasangan teks–latar di bawah sudah dicek kontrasnya ≥ 4,5:1 (SB9-NF-14).

| Token | Mode terang | Mode gelap | Dipakai untuk |
|---|---|---|---|
| `primary` | `#1B5FAA` biru bahari | `#5AA9F0` | Header, navigasi aktif, tombol utama, tautan |
| `on-primary` | `#FFFFFF` | `#0B1A2E` | Teks di atas tombol/header utama |
| `primary-soft` | `#E3EEFA` | `#12263F` | Latar kartu terpilih, baris tabel aktif |
| `accent` | `#C2255C` pink | `#F48FB1` | Penanda kartu, ikon pendukung, badge peringkat |
| `accent-soft` | `#FCE4EC` | `#3A1F2E` | Latar badge/chip pink |
| `background` | `#FFFFFF` putih | `#0B1A2E` | Latar halaman |
| `surface` | `#F3F8FD` | `#12263F` | Kartu, panel, modal |
| `text` | `#0F2540` | `#EAF2FB` | Teks utama |
| `text-muted` | `#4A5D75` | `#A9BBD0` | Teks keterangan |
| `success` | `#1E7A3A` | `#57C27A` | Pesan berhasil (hijau) |
| `warning` | `#8A5200` | `#F2B84B` | Tersimpan sementara / peringatan (kuning) |
| `danger` | `#C62828` | `#EF6B6B` | Pesan gagal (merah) |
| `brand` | `#1B5FAA` | `#0E3460` | Pita header dan panel sekolah di halaman Masuk (D-55) |
| `on-brand` | `#FFFFFF` | `#FFFFFF` | Teks di atas pita `brand` |
| `sand` | `#F6EEE1` pasir | `#29261F` | Latar catatan keterangan (bukan pesan status), kartu nama di menu (D-55) |
| `line` | `#D3E0EE` | `#24405F` | Garis tipis panel, tabel, dan pemisah (bukan teks) |

Aturan tema:
- Pink hanya untuk aksen dan penanda, **tidak dipakai untuk pesan gagal** agar tidak tertukar dengan merah.
- Mode gelap mengikuti pengaturan perangkat (`prefers-color-scheme`) secara bawaan, ada tombol ganti manual, dan pilihan pengguna disimpan (localStorage dengan try/catch).
- Huruf dasar ≥ 16 px, tombol sentuh minimal 48×48 px (SDBM-UI-01).
- Pesan status selalu pakai warna + ikon + teks bahasa Indonesia (SDBM-UI-03).
- Setiap layar baru dicek di mode terang dan gelap; tangkapan layar keduanya dimasukkan ke `docs/frontend/screens.md`.

---

## 6. Aturan teknis lain

1. Nama tabel, kolom, endpoint, dan kode layar sama persis dengan C300.
2. Angka batas dari C200 disimpan di `school_settings`/konfigurasi, tidak ditulis langsung di kode: radius ≤ 100 m, kemiripan wajah ≥ 0,60, liveness ≥ 0,50.
3. Foto wajah mentah tidak pernah disimpan; hanya embedding terenkripsi AES-256.
4. Log audit tidak bisa dihapus/diubah lewat aplikasi.
5. Hak akses dicek di server sesuai Tabel 3.7 C300.
6. Rahasia ada di `.env` (tidak di-commit); sediakan `.env.example` di backend dan frontend.
7. Cakupan tes otomatis fitur utama ≥ 70% per bagian (SB9-NF-17).
8. Absen guru **hanya absen masuk**; tidak ada absen pulang.
