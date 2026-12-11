// Rekap Kelas untuk guru wali (F-14; SB9-F-05, Tabel 3.7 "rekap kelas wali"). API-39 hanya
// mengembalikan kelas yang diwalikan guru ini; server menolak kelas lain (403 not_homeroom).
import { StatusMessage } from '../components/StatusMessage';
import { StudentReportPanel } from '../components/StudentReportPanel';
import type { ReportClass } from '../lib/reports';
import { useApiResource } from '../lib/useApiResource';

export function ClassRecapPage() {
  const classes = useApiResource<{ items: ReportClass[] }>('/reports/classes', 0, 'Gagal: Daftar kelas tidak bisa dimuat');
  const items = classes.data?.items;
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold">Rekap Kelas</h1>
        <p className="text-text-muted">Rekap kehadiran siswa kelas wali per bulan, unduh sebagai Excel atau PDF.</p>
      </header>
      {classes.error && <StatusMessage variant="danger">{classes.error}</StatusMessage>}
      {classes.loading && !items && <p className="text-text-muted">Memuat kelas wali…</p>}
      {items && items.length === 0 && (
        <StatusMessage variant="warning">Anda belum menjadi wali kelas. Rekap kelas hanya untuk wali kelas.</StatusMessage>
      )}
      {items && items.length > 0 && <StudentReportPanel classes={items} canCorrect />}
    </div>
  );
}
