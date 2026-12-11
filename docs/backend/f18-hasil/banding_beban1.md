| Permintaan | Dinilai | Rata-rata ringan (ms) | Rata-rata 50 pengguna (ms) | Rasio | p95 50 pengguna (ms) | Batas p95 (ms) | Gagal | Hasil |
|---|---|---|---|---|---|---|---|---|
| API-01 login | batas | 146 | 200 | 1,37 | 320 | 2.000 | 0,0% | Lulus |
| API-22 log audit | batas | 22 | 22 | 0,99 | 36 | 2.000 | 0,0% | Lulus |
| API-23 profil guru | batas | 17 | 22 | 1,32 | 45 | 2.000 | 0,0% | Lulus |
| API-24 kelas guru | batas | 14 | 37 | 2,61 | 82 | 2.000 | 0,0% | Lulus |
| API-27 status hari ini + nonce | presensi | 15 | 23 | 1,50 | 50 | 2.000 | 0,0% | Lulus |
| API-28 riwayat absen | batas | 11 | 23 | 2,10 | 48 | 2.000 | 0,0% | Lulus |
| API-29 absen masuk (GPS + wajah) | presensi | 158 | 202 | 1,28 | 400 | 2.000 | 0,0% | **Gagal** |
| API-32 daftar sesi | batas | 41 | 153 | 3,75 | 167 | 2.000 | 0,0% | Lulus |
| API-33 buka sesi | presensi | 26 | 50 | 1,92 | 100 | 2.000 | 0,0% | **Gagal** |
| API-34 detail sesi | batas | 14 | 41 | 2,86 | 140 | 2.000 | 0,0% | Lulus |
| API-36 pindai kartu | presensi | 45 | 45 | 0,98 | 81 | 1.000 | 0,0% | Lulus |
| API-38 tutup sesi | batas | 30 | 27 | 0,90 | 35 | 2.000 | 0,0% | Lulus |
| API-40 rekap guru | batas | 59 | 55 | 0,93 | 76 | 2.000 | 0,0% | Lulus |
| API-41 unduh rekap guru | batas | 190 | 218 | 1,14 | 479 | 4.000 | 0,0% | Lulus |
| API-42 rekap siswa | batas | 44 | 38 | 0,87 | 86 | 2.000 | 0,0% | Lulus |
| API-44 dashboard | batas | 88 | 100 | 1,13 | 260 | 2.000 | 0,0% | Lulus |
| API-45 peringkat paling awal | batas | 51 | 38 | 0,76 | 68 | 2.000 | 0,0% | Lulus |
