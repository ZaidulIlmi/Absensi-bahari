# F-13 — Cetak kartu QR siswa (Backend)

- Tanggal: 2026-12-10
- Status: Selesai
- Kode spesifikasi: SB9-F-04, SB9-NF-07
- Referensi C300: Tabel 3.5 API-14; Tabel 3.7 (kelola siswa: Admin TU); 3.2 `students.qr_token`, `classrooms`; layar S07

## Tes yang ditulis lebih dulu

`tests/test_qr_cards.py`. PDF dirender ke gambar dengan pypdfium2, lalu QR didekode dengan ZXing (zxing-cpp) dan jsQR. jsQR adalah dekoder yang dipakai S04 F-12; ia dijalankan lewat Node dan dilewati bila `frontend/node_modules` tidak ada.

| Kelompok | Kasus |
|---|---|
| Hak akses dan error | Kepsek dan Guru 403; kelas tidak ada 404; **kelas tanpa siswa aktif → 422 dengan pesan C200** "Gagal: Tidak ada data siswa pada kelas yang dipilih" |
| Isi PDF | **10 siswa → 2 lembar A4, QR per lembar [8, 2]**, semua kode cocok; header berkas, `no-store`, `X-Card-Count` |
| Terbaca | QR terbaca di render 100 dpi (setara foto kamera); **QR terbaca jsQR** (pemindai F-12) |
| Teks kartu | nama sekolah, judul kartu, nama, NIS, "Kelas 5B"; **kode kartu tidak ada sebagai teks** |
| Aturan | hanya siswa aktif; siswa terpilih saja (nama berkas `-2-siswa`); siswa terpilih dari kelas lain 422; nama sangat panjang tetap muat dan terbaca |
| Kinerja | **40 siswa (5 lembar) < 5 detik** |
| Audit | `qr_cards_printed` berisi kelas, jumlah kartu, dan lembar, tanpa kode kartu |
| Logo | tanpa logo → 0 gambar dan teks "SD BM9"; dengan `SCHOOL_LOGO_PATH` → tepat 1 gambar |

**Hasil pertama dijalankan (sebelum kode): 15 gagal.** Rute belum ada, sehingga semua permintaan dijawab 404. Tes 403 juga gagal karena 404 ≠ 403.

Saat kode dibuat:
- **Kesalahan kode yang ditemukan tes:** logo pengganti tercetak dalam dua baris ("SD" / "BM9"). Diperbaiki jadi satu baris.
- **Kesalahan tes:** tes jsQR memotong seperempat atas halaman (74 mm), padahal kartu pertama ada di 31,5–85,5 mm dari atas, sehingga QR terpotong. Potongan diubah menjadi 30% tinggi halaman (±89 mm), satu kartu utuh.
- Tiga tes ditulis **setelah** kode, saat merapikan tata letak:
  - `test_nama_120_karakter_dipotong_rapi_tiga_baris`;
  - `test_logo_rusak_atau_tidak_ada_pakai_pengganti` (termasuk berkas logo rusak);
  - `test_api14_siswa_terpilih_maksimal_200`.

## Yang dibangun

- `app/services/qr_cards.py`:
  - `render_cards(cards, title, logo_path)`: PDF A4, 8 kartu per lembar, footer "lembar 1/2";
  - `page_count`, `CardData`;
  - `_draw_qr`: modul QR segno digabung per baris menjadi persegi panjang vektor;
  - `_name_lines`: ukuran huruf dan bungkus nama;
  - `_load_logo`: logo rusak → pengganti.
- `app/api/classes.py`: API-14 `print_qr_cards`, yang memeriksa kelas, siswa aktif, dan siswa terpilih, lalu menulis log audit dan mengirim header berkas.
- `app/core/config.py`: `school_logo_path` (`SCHOOL_LOGO_PATH`).
- `app/main.py`: CORS `expose_headers` = `Content-Disposition`, `X-Card-Count`.
- `app/services/audit.py`: aksi `qr_cards_printed`.

## File yang dibuat / diubah

- Baru: `app/services/qr_cards.py`, `tests/test_qr_cards.py`
- Diubah:
  - `app/api/classes.py`, `app/core/config.py`, `app/main.py`, `app/services/audit.py`;
  - `pyproject.toml`, `.env.example`.
- Dok:
  - `docs/backend/{api,security,deployment,CHANGELOG}.md`;
  - `docs/decisions.md` (D-47);
  - `docs/traceability.md`.

## Perubahan database / API / model

- Database: tidak ada.
- API:
  - API-14 baru;
  - query tambahan `student_id` (D-47);
  - header `X-Card-Count` dibuka lewat CORS.
- Model: tidak ada.
- Dependensi:
  - utama: `reportlab` (BSD), `segno` (BSD);
  - dev: `pypdfium2` (Apache-2.0/BSD-3), `zxing-cpp` (Apache-2.0), `pillow`.

## Cara menjalankan dan mencoba

```bash
cd backend
pip install -e ".[dev]"
uvicorn app.main:app --port 8000
# token Admin TU
curl -o kartu-4A.pdf -H "Authorization: Bearer <token>" \
  "localhost:8000/api/admin/classes/1/qr-cards.pdf"
# kartu pengganti dua siswa
curl -o pengganti.pdf -H "Authorization: Bearer <token>" \
  "localhost:8000/api/admin/classes/1/qr-cards.pdf?student_id=7&student_id=9"
```

Logo sekolah: isi `SCHOOL_LOGO_PATH=/path/logo.png` di `backend/.env`, lalu jalankan ulang server.

## Hasil pengujian

- Tes otomatis backend: **582 lulus, 0 gagal** (564 lama + 18 baru). Cakupan total **99%**: `services/qr_cards.py` 100%, `api/classes.py` 99%. ruff bersih.
- **Target SB9-F-04 (PDF ≤ 5 detik):** waktu membuat PDF di komputer pengembang, rata-rata dari 20 percobaan:

  | Siswa | Lembar | Rata-rata | Maks | Ukuran |
  |---|---|---|---|---|
  | 8 | 1 | 34 ms | 46 ms | 15 KB |
  | 40 | 5 | 167 ms | 174 ms | 74 KB |
  | 200 | 25 | 855 ms | 876 ms | 367 KB |

- **QR terbaca pemindai F-12:**
  - semua QR terbaca ZXing di 200 dpi dan 100 dpi;
  - kartu pertama terbaca jsQR, dekoder fallback S04, di render 150 dpi.
- **Uji cetak fisik** (printer sekolah, laminasi, kamera HP Android) belum dilakukan. Ini dicatat untuk uji lapangan F-21.

## Keputusan dan penyimpangan

- **D-47:**
  - PDF di server (ReportLab), QR vektor segno koreksi Q;
  - kartu ukuran KTP 2 × 4 per A4;
  - tema token terang;
  - logo dari `SCHOOL_LOGO_PATH` dengan pengganti;
  - **cetak siswa terpilih** (C200 "per orangan"; C300 hanya per kelas);
  - siswa nonaktif tidak dicetak;
  - aturan nama panjang.

## Masalah yang diketahui / pekerjaan lanjutan

- Huruf Helvetica bawaan PDF tidak memuat aksara non-Latin. Bila kelak ada nama non-Latin, tanamkan huruf TTF (mis. Noto Sans).
- Logo asli sekolah belum ada di repo (D-13). Saat tersedia, isi `SCHOOL_LOGO_PATH` di server.
