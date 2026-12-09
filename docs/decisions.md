# Keputusan Teknis

Setiap keputusan teknis atau penyimpangan dari C300/C200 dicatat di sini (AGENTS.md bagian 2). Urutan: terbaru di bawah.

| ID | Tanggal | Status |
|---|---|---|
| D-01 … D-07 | 2026-12-09 | Sudah diputuskan (disalin dari BUILD_PLAN.md bagian D) |
| D-08 | 2026-12-09 | Sudah diputuskan (F-00) |
| D-09 | 2026-12-09 | **Perlu diputuskan**: hosting dan anggaran |
| D-10 | 2026-12-09 | **Perlu diputuskan**: isi SB9-C-05 dan SB9-UI-01 |
| D-11 | 2026-12-09 | Catatan: dokumen C200/C300 tidak ada di repo |

---

## Sudah diputuskan (dari BUILD_PLAN.md bagian D)

### D-01 — Absen guru hanya absen masuk
Tidak ada absen pulang. Menyimpang dari C300 Tabel 3.7 ("masuk/pulang"); C300 perlu diperbarui.

### D-02 — Absen guru tanpa internet dipakai
Absen offline disimpan di browser lalu disinkronkan otomatis (F-11). Menambah C300 Tabel 2.1.

### D-03 — Peringkat datang paling awal
Fitur peringkat guru dan siswa (F-16) dengan kode sementara **SB9-F-10**; perlu ditambahkan ke C200/C300.

### D-04 — Repo dan dokumentasi dipisah backend / frontend / ML
Lihat struktur di AGENTS.md bagian 1.

### D-05 — Tes dulu, satu fitur sampai selesai
Lihat AGENTS.md bagian 4.

### D-06 — Warna biru, pink, putih dengan mode gelap
Mengikuti logo sekolah; token di AGENTS.md bagian 5. C300 3.4 perlu diperbarui.

### D-07 — Tumpukan teknologi
Mengikuti tabel BUILD_PLAN.md bagian A (FastAPI, MySQL/MariaDB, React + Vite + TS, ONNX Runtime server + onnxruntime-web, dst.).

---

## D-08 — Rincian penyiapan (F-00)

1. **Nama paket Python ML: `sb9_ml`** (di `ml/src/sb9_ml`), bukan `ml`. Alasan: nama `ml` terlalu umum dan mudah bentrok dengan paket lain atau dengan folder `ml/` itu sendiri saat diimpor. Yang dimaksud "paket `ml`" di AGENTS.md adalah paket ini.
2. **Versi Python dikunci 3.11** (`requires-python = ">=3.11,<3.12"`) sesuai BUILD_PLAN.
3. **Prefix API `/api`**, dokumentasi interaktif FastAPI di `/api/docs` agar satu prefix bisa diteruskan Nginx.
4. **`GET /api/health` tanpa login dan tanpa database**, supaya bisa dipakai monitor uptime (SB9-NF-09) dan cek cepat setelah pindah server (SB9-NF-16). Belum punya kode API C300; diberi label `API-00` di `docs/backend/api.md`.
5. **Playwright hanya Chromium di F-00**; Firefox dan WebKit ditambahkan di F-19 (SB9-NF-15) agar CI awal cepat.
6. **Tailwind CSS v4** (plugin `@tailwindcss/vite`); token warna ditulis di F-01.
7. **Coverage minimum 70%** dipasang sebagai syarat gagal di ketiga bagian (`fail_under` pytest-cov, `thresholds` Vitest) sesuai SB9-NF-17.

---

## D-09 — Hosting dan anggaran (PERLU DIPUTUSKAN)

**Masalah.** C300 3.7 memakai *web hosting* Rp399.000/tahun, sedangkan C200 SB9-NF-16 menyebut VPS Ubuntu 22.04. FastAPI + ONNX Runtime + MySQL tidak bisa berjalan di web hosting biasa; perlu VPS. Batas biaya SB9-C-01: **≤ Rp725.000/tahun**.

**Hasil cek harga (2026-12-09, dari halaman penyedia; harga promo dan bisa berubah, belum termasuk domain dan pajak):**

| Penyedia | Paket | Per bulan | ± Per tahun |
|---|---|---|---|
| Noctis | Starter 2 GB (shared vCPU) | Rp94.000 | Rp1.130.000 |
| HostingEkspres | VPS Basic 2 vCPU / 2 GB / 40 GB NVMe | Rp99.000 | Rp1.190.000 |
| Host.id | Lite 2.2 (2 vCPU / 2 GB) | Rp125.000 | Rp1.500.000 |
| JetPod | VPS Basic 2 vCPU / 2 GB | Rp157.000 | Rp1.880.000 |
| IDCloudHost | NVME 3 (2 CPU / 2 GB) | Rp270.000 | Rp3.240.000 |
| VPS Indonesia | Basic 2 GB (angka tidak konsisten antarsumber) | Rp40.000–65.000 | Rp480.000–780.000 |

**Kesimpulan sementara.** Spesifikasi yang disarankan (±2 vCPU / 2 GB) umumnya **melebihi** Rp725.000/tahun (±Rp1,1–1,9 juta). Hanya paket sangat murah yang mungkin masuk, dan spesifikasinya perlu dicek ulang.

**Pilihan untuk diputuskan bersama mitra/dosen:**
- A. Cari VPS ≤ Rp725.000/tahun (mis. 1–2 GB RAM), lalu buktikan di F-18 bahwa target kinerja tetap tercapai.
- B. Naikkan anggaran SB9-C-01 (ubah C200).
- C. Pakai server milik sekolah/yayasan yang sudah ada.

Setelah diputuskan: perbarui bagian ini, C300 3.7, dan `docs/backend/deployment.md`.

## D-10 — SB9-C-05 dan SB9-UI-01 (PERLU DIPUTUSKAN)
Isinya belum jelas di C200 (BUILD_PLAN bagian D). Ditandai "isi belum diketahui" di `docs/traceability.md`.

## D-11 — Dokumen C200 dan C300 tidak ada di repo
Saat F-00, file `C200_Kelompok1` dan `Template_C300_Sederhana kelompok 1` tidak ada di folder proyek. Daftar kode di `docs/traceability.md` disusun dari BUILD_PLAN.md dan **harus dicocokkan dengan Tabel 1.1 C300**. Disarankan menaruh kedua dokumen (atau ringkasannya) di `docs/sumber/` agar bisa dirujuk saat F-02 (tabel database) dan F-03 dst. (daftar API dan Tabel 3.7 hak akses).
