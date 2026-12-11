# F-20 — Deploy, cadangan, dan pindah server (Backend)

- Tanggal: 2026-12-11
- Status: **Sebagian.**
  - Selesai:
    - skrip pasang, cadangan, pulih, cek, dan paket rilis;
    - layanan systemd dan hak database per tabel;
    - perbaikan contoh Nginx untuk Ubuntu 22.04;
    - gladi cadangan → pulih 137.000 data di MariaDB lokal (16 detik, jumlah data sama persis);
    - runbook `docs/backend/deployment.md`.
  - Belum (butuh VPS; hosting belum diputuskan, D-09):
    - gladi `install.sh` di Ubuntu 22.04 sungguhan;
    - sertifikat Let's Encrypt dan uji TLS dari luar;
    - simulasi pindah server ≤ 4 jam dengan stopwatch;
    - monitor uptime luar.
  - Gladi di laptop lewat WSL tidak bisa: Virtual Machine Platform mati, WSL1 belum aktif. Protokol gladi ada di bawah.
- Kode spesifikasi: SB9-NF-08, SB9-NF-09, SB9-NF-10, SB9-NF-16 (juga SB9-NF-07: hak database log audit)
- Referensi C300: 3.1 arsitektur (Nginx → FastAPI → MySQL), 3.6 keamanan, 3.7 rencana hosting; C200 SB9-NF-09 (≥ 99% pukul 06.00–17.00), SB9-NF-10 (RPO ≤ 24 jam, RTO ≤ 2 jam), SB9-NF-16 (Ubuntu 22.04, pindah ≤ 4 jam)

## Tes yang ditulis lebih dulu

`backend/tests/test_deploy.py` (31 tes):

| Kelompok | Kasus |
|---|---|
| Hak database (4) | Setiap tabel di `Base.metadata` mendapat GRANT per tabel, tanpa `ON sb9.*`; `audit_logs` hanya `SELECT, INSERT`; nama user/database berisi sisipan SQL (`sb9'; DROP USER root; --`, ``sb9`; --``) ditolak; CLI `python -m app.db.grants` mencetak SQL |
| Mutu skrip (12) | Kelima skrip: `#!/usr/bin/env bash`, `set -euo pipefail`, menyebut kode SB9-NF, lulus `bash -n`, berakhiran LF; `.gitattributes` menjaga LF di `backend/deploy/**`; tidak ada kata sandi/kunci tertulis di skrip |
| `install.sh` (2) | Rahasia dibuat acak (`secrets`), `FACE_EMBEDDING_KEY` dan `JWT_SECRET` hanya dibuat bila belum ada (`envensure`), `APP_ENV production`, `alembic upgrade head`, hak per tabel; HTTPS (certbot + `--self-signed`), ufw 22/80/443, layanan systemd diaktifkan, `verify.sh` di akhir |
| `backup.sh` (1) | `mysqldump --single-transaction` dialirkan ke `gzip` → `gpg --symmetric --cipher-algo AES256`, tidak ada `.sql` polos, `.sha256`, rotasi `BACKUP_KEEP_DAYS`, rclone, `--kit` |
| `restore.sh` (1) | Urutan: `sha256sum -c` dan dekripsi uji **sebelum** `DROP DATABASE`; cadangan `sebelum-pulih` sebelum menimpa; migrasi + hak per tabel + cek kesehatan setelahnya |
| `verify.sh` (1) | Mencakup layanan, alembic head, hash model, HSTS, CSP, 301, TLS 1.2 ditolak, `audit_logs` 1142, umur cadangan |
| `release.sh` (1) | Memakai `git archive`, tidak membawa `.env`, `perf/out`, `node_modules`, `.onnx` |
| systemd (3) | API: user `sb9`, `127.0.0.1:8000`, `--workers 1`, `--proxy-headers`, `Restart=always`, `EnvironmentFile`; timer cadangan harian + `Persistent=true` (RPO ≤ 24 jam); cek kesehatan ≤ 5 menit |
| Nginx (2) | Contoh berisi domain/lokasi sertifikat yang diganti `install.sh`; jalan di Nginx 1.18 (tanpa `http2 on;`) |
| `envfile.py` (4) | `set` mengganti/menambah baris; `ensure` tidak menimpa nilai yang ada; `get` + `dbpass` (kata sandi dari URL, `%40` → `@`); nilai multibaris ditolak |

**Hasil pertama dijalankan (sebelum kode):**
- Berkas tes gagal saat dikumpulkan, karena `app.db.grants` belum ada.
- Setelah `grants.py` dibuat, **22 tes gagal** karena skrip deploy belum ada.
- Tes Nginx 1.18 ditulis setelah meninjau versi Nginx di Ubuntu 22.04, dan gagal pada contoh F-17 (`http2 on;` baru ada di Nginx 1.25.1).
- Dua tes awalnya terlalu harfiah. Mereka mencari `APP_ENV=production` dan `alembic upgrade head` persis, padahal skrip menulis lewat `envset "$ENV" APP_ENV production` dan `"$VENV/bin/alembic" upgrade head`. Polanya dilonggarkan; maksudnya tetap.

## Yang dibangun

- **`app/db/grants.py`** — `grant_statements(user, host, database)`: GRANT per tabel dari model, `audit_logs` hanya baca + tambah (SB9-NF-07, lapisan database di bawah penjaga ORM D-32). Bisa dijalankan sebagai CLI.
- **`deploy/install.sh`** — pemasang VPS Ubuntu 22.04 yang aman diulang, 11 langkah, waktu tiap langkah dicetak:
  - paket dan PPA deadsnakes (Python 3.11);
  - MariaDB UTC/utf8mb4/localhost;
  - user `sb9` dan folder rilis;
  - rahasia di `/etc/sb9` yang tidak pernah ditimpa;
  - user DB `sb9_app`/`sb9_migrate`;
  - venv + model;
  - systemd;
  - migrasi + hak + seed, atau pulih dari cadangan;
  - Nginx + Let's Encrypt (atau self-signed);
  - ufw;
  - `verify.sh`.
  - Opsi `--kit` dan `--restore` untuk pindah server.
- **`deploy/backup.sh`** — cadangan `mysqldump | gzip | gpg AES-256`, `.sha256`, `.counts`, `LAST_OK`, rotasi 14 hari, salinan rclone, `--label`, `--kit`.
- **`deploy/restore.sh`** — pemulihan dengan urutan aman (cek dulu, cadangkan data sekarang, baru timpa), migrasi naik ke versi rilis, hak per tabel, tunggu sehat, cetak lama pemulihan.
- **`deploy/verify.sh`** — daftar cek OK/GAGAL untuk NF-07/08/09/10/16. HTTPS dicek lewat `curl --resolve`, jadi bisa sebelum DNS dipindah.
- **`deploy/release.sh`** — paket rilis `dist-release/sb9-<tanggal>-<commit>.tar.gz` + `.sha256`; menolak folder kerja yang belum di-commit kecuali `--allow-dirty`.
- **`deploy/envfile.py`** — baca/tulis berkas env (stdlib saja, tulis atomik, mode berkas dipertahankan).
- **`deploy/systemd/`**:
  - `sb9-api.service` (hardening `NoNewPrivileges`, `ProtectSystem=full`, `ProtectHome`, `PrivateTmp`);
  - `sb9-backup.service` + `.timer` (01.30 WIB, `Persistent`);
  - `sb9-health.service` + `.timer` (2 menit, restart API bila tidak sehat).
- **`deploy/nginx/sb9.conf.example`** — `listen 443 ssl http2;` (Nginx 1.18 di Ubuntu 22.04 tidak mengenal `http2 on;`, sehingga `nginx -t` gagal).
- Bagian ML: `python -m sb9_ml.download --verify` dan `--from DIR` ([laporan ML](../../ml/tasks/F-20-deploy-cadangan-pindah-server.md)).

## File yang dibuat / diubah

- Baru:
  - `backend/app/db/grants.py`;
  - `backend/deploy/{install,backup,restore,verify,release}.sh`, `backend/deploy/envfile.py`;
  - `backend/deploy/systemd/` (5 unit);
  - `backend/tests/test_deploy.py`.
- Diubah:
  - `backend/deploy/nginx/sb9.conf.example`;
  - `.gitattributes` (`backend/deploy/** text eol=lf`);
  - `.gitignore` (`dist-release/`).
- Dokumen: `docs/backend/deployment.md` (ditulis ulang menjadi runbook), `security.md`, `CHANGELOG.md`, laporan ini, `docs/decisions.md` (D-54), `docs/traceability.md`, `README.md`, `BUILD_PLAN.md`.

## Perubahan database / API / model

- Database: **tidak ada perubahan skema/migrasi.** Hak akses user aplikasi di server menjadi per tabel (`app/db/grants.py`).
- API: tidak ada.
- Model: tidak ada (hanya alat unduh/cek, lihat laporan ML).

## Cara menjalankan dan mencoba

```bash
# tes
cd backend && .venv/Scripts/python -m pytest tests/test_deploy.py -q
# paket rilis (komputer pengembang, Git Bash)
backend/deploy/release.sh
# di server: lihat docs/backend/deployment.md bagian 2–9
```

## Hasil pengujian

- Tes otomatis:
  - backend **715 lulus**, 0 gagal (31 baru), cakupan **99,20%**;
  - ML 110 lulus (4 baru), cakupan 99%;
  - frontend Vitest 571 lulus (tidak ada perubahan kode frontend);
  - ruff bersih.
- `release.sh --allow-dirty` (gladi): 232 detik (sebagian besar `npm ci` + build). Hasilnya `sb9-20261211-8b7d40f-dirty.tar.gz` **3,6 MB**. Isinya dicek: tidak ada `.env`, `perf/out`, `node_modules`, `.onnx`, `.venv`, atau egg-info; skrip berakhiran LF.

### Gladi cadangan → pulih (SB9-NF-10)

Lingkungan:
- laptop pengembang Windows 11, MariaDB 10.11 lokal, Git Bash, gpg bawaan Git for Windows;
- database uji `sb9_test` (bukan `sb9`), diisi `python -m perf.seed`: **137.000 data presensi** (12.000 absen guru + 125.000 status siswa), 62 user, 625 siswa. Ukurannya ±1 tahun ajaran sekolah ini.

Cara:
- **`backup.sh` asli** dijalankan dengan `SB9_ADMIN_ENV` menunjuk berkas uji. `mysql`/`mysqldump` dibungkus agar memakai berkas login sementara, pengganti soket root di Linux.
- Pemulihan dijalankan **langkah demi langkah dengan perintah yang sama seperti `restore.sh`**, karena `restore.sh` sendiri butuh root dan `systemctl`.
- API dihidupkan sebagai uvicorn di port 8002, bukan systemd.

| Langkah | Waktu kumulatif |
|---|---|
| Cadangan (`backup.sh`): dump + gzip + gpg AES-256 | 3 detik → berkas **1,5 MB** |
| Pulih 1: `sha256sum -c` + dekripsi uji + `gzip -t` | 0,76 s |
| Pulih 2: cadangan `sebelum-pulih` | 3,11 s |
| Pulih 3: DROP/CREATE database | 3,51 s |
| Pulih 4: impor | 9,97 s |
| Pulih 5: `alembic upgrade head` | 12,24 s |
| Pulih 6: API hidup, `/api/health` 200 | 15,89 s |
| **Total pemulihan** | **16,4 detik** |

- Jumlah baris sebelum dan sesudah **sama persis** (`.counts`: users 62, students 625, teacher_attendances 12.000, student_attendances 125.000, audit_logs 0). `alembic current` = `0002 (head)`.
- **Uji negatif:**
  - berkas cadangan diubah 1 byte → `sha256sum -c` gagal;
  - tanpa `.sha256`, gpg menolak ("encrypted message has been manipulated!", exit 2);
  - kata sandi salah → "decryption failed: Bad session key" (exit 2).
  - Pada ketiganya, pemulihan berhenti **sebelum** database disentuh.
- **Penilaian terhadap target C200:**
  - **RTO ≤ 2 jam:** bagian database 16 detik. Sisanya waktu manusia: mengetahui ada masalah, login SSH, memilih berkas, mengunduh dari rclone (±1,5 MB). Jauh di bawah 2 jam, tetapi angka di VPS sungguhan dan dengan stopwatch belum diukur.
  - **RPO ≤ 24 jam:** dijamin timer harian 01.30 + `Persistent=true`, dicek `verify.sh` (≤ 26 jam). Belum diamati berjalan sungguhan di systemd.
- Data rekaan dan berkas sementara dihapus setelah gladi:
  - cadangan;
  - `backup.pass` uji;
  - berkas login MariaDB;
  - proses uvicorn.

### Belum diukur

| Target | Kenapa belum | Kapan |
|---|---|---|
| SB9-NF-16 pindah server ≤ 4 jam | Butuh 2 mesin Ubuntu 22.04 (VPS atau WSL) | Saat VPS ada, protokol di bawah |
| Lama `install.sh` di Ubuntu 22.04 | Idem | Idem |
| SB9-NF-08 sertifikat sungguhan, TLS 1.2 ditolak dari luar | Butuh domain + IP publik | Idem |
| SB9-NF-09 ≥ 99% pukul 06.00–17.00 | Butuh ±1 bulan operasi + monitor luar | UAT F-21 |
| SB9-NF-04 ulang di VPS (sisa F-18) | Butuh VPS | Saat VPS ada |

## Protokol gladi di Ubuntu 22.04 (dijalankan saat VPS ada)

Catat waktu setiap langkah (stopwatch + keluaran `== [Ns]` dari `install.sh`) di tabel hasil laporan ini.

1. **Pasang baru** (server A): `release.sh` dari commit bersih → `install.sh --release … --domain … --email …`. Catat lama total, lalu `verify.sh` semua OK. Dari luar server: `curl -I http://` → 301, `openssl s_client -tls1_2` gagal, nilai SSL Labs.
2. **Data uji:** buat database `sb9_perf`, jalankan `perf.seed` dengan `DATABASE_URL` ke database itu, salin isinya ke `sb9` **hanya di server gladi** (bukan server sekolah yang sudah dipakai). Bisa juga memakai data rekaman nyata bila sekolah sudah mengisi.
3. **Cadangan terjadwal:** biarkan semalam. Esok paginya `journalctl -u sb9-backup` ada "OK" pukul 01.30, `LAST_OK` terbaru, salinan ada di remote rclone.
4. **Pulih:** `restore.sh <cadangan>`. Catat lama (target ≤ 2 jam termasuk mengunduh dari remote), bandingkan `.counts`.
5. **Pindah server A → B** (VPS kedua, Ubuntu 22.04 bersih) mengikuti `deployment.md` bagian 8, dengan stopwatch dari "umumkan jeda" sampai "verify OK + absen masuk berhasil di HP". Target ≤ 4 jam. Cek juga bahwa wajah guru yang direkam di A **tetap cocok** di B, yang membuktikan `FACE_EMBEDDING_KEY` ikut.
6. **Kesehatan:** `kill -9` proses uvicorn → hidup lagi oleh systemd ≤ 10 detik. `systemctl stop sb9-api` → dihidupkan `sb9-health` ≤ 2 menit.
7. **Uji beban** F-18 dari komputer lain ke domain dengan `sb9_perf`.

## Keputusan dan penyimpangan

Lihat **D-54** di `docs/decisions.md`. Ringkasnya:
- systemd langsung, **bukan Docker Compose** seperti tertulis di BUILD_PLAN bagian A. Alasannya RAM VPS 2 GB, satu aplikasi, dan model ONNX yang dibagi dengan Nginx;
- Python 3.11 dari PPA deadsnakes (Ubuntu 22.04 membawa 3.10);
- cadangan gpg AES-256 + kit pemulihan terpisah;
- dua user database;
- `http2` gaya Nginx 1.18;
- gladi Linux ditunda.

## Masalah yang diketahui / pekerjaan lanjutan

- **Hosting belum diputuskan (D-09)**, sehingga semua gladi server sungguhan tertunda. Tanpanya, SB9-NF-08/09/10/16 berstatus Sebagian.
- `install.sh` belum pernah dijalankan di Ubuntu. Isinya sudah dicek `bash -n` dan tes isi. Kesalahan yang mungkin muncul baru diketahui saat gladi pertama, mis. nama paket atau urutan certbot.
- Gladi WSL di laptop ini gagal: WSL2 `HCS_E_SERVICE_NOT_AVAILABLE` (Virtual Machine Platform mati), WSL1 belum aktif. Image Ubuntu 22.04 sudah diunduh dan dicek, disimpan di luar repo, dan bisa dipakai bila fitur Windows itu dinyalakan (butuh restart + hak admin).
- Pembaruan rilis memakai `install.sh` ulang. Belum ada rollback otomatis bila migrasi gagal: pulihkan cadangan `sebelum-rilis` (bagian 3 deployment).
- Monitor uptime luar (UptimeRobot dsb.) didaftarkan saat VPS ada, atas nama/email sekolah.
- `SB9_ML_THREADS` dan uji beban perlu diulang di VPS (sisa F-18).
