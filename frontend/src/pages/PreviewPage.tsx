// Halaman pratinjau tema dan komponen (F-01, D-15). Mulai F-03 dipindah ke /pratinjau (tanpa login, data contoh).
import { Button } from '../components/Button';
import { DataTable, type Column } from '../components/DataTable';
import { StatusMessage } from '../components/StatusMessage';
import { ROLE_LABELS, type Role } from '../layout/navigation';
import { TOKEN_NAMES, type TokenName } from '../theme/tokens';

// Kelas ditulis lengkap agar terbaca Tailwind (tidak boleh dirangkai dinamis).
const SWATCH_CLASS: Record<TokenName, string> = {
  primary: 'bg-primary',
  'on-primary': 'bg-on-primary',
  'primary-soft': 'bg-primary-soft',
  accent: 'bg-accent',
  'accent-soft': 'bg-accent-soft',
  background: 'bg-background',
  surface: 'bg-surface',
  text: 'bg-text',
  'text-muted': 'bg-text-muted',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  brand: 'bg-brand',
  'on-brand': 'bg-on-brand',
  sand: 'bg-sand',
  line: 'bg-line',
};

interface DemoRow {
  no: number;
  nama: string;
  kelas: string;
}

const DEMO_ROWS: DemoRow[] = Array.from({ length: 60 }, (_, i) => ({
  no: i + 1,
  nama: `Siswa Contoh ${i + 1}`,
  kelas: `${(i % 6) + 1}${'ABC'[i % 3]}`,
}));

const DEMO_COLUMNS: Column<DemoRow>[] = [
  { key: 'no', header: 'No' },
  { key: 'nama', header: 'Nama siswa' },
  { key: 'kelas', header: 'Kelas' },
];

interface PreviewPageProps {
  role: Role;
  onRoleChange: (role: Role) => void;
}

export function PreviewPage({ role, onRoleChange }: PreviewPageProps) {
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="page-title">Portal Kehadiran Guru &amp; Siswa</h1>
        <p className="text-text-muted">
          Pratinjau tema dan komponen untuk pengembang (data contoh, bukan data sekolah).
        </p>
      </header>

      <section className="flex flex-col gap-3" aria-labelledby="judul-peran">
        <h2 id="judul-peran" className="text-xl font-bold">
          Peran (pratinjau menu)
        </h2>
        <fieldset className="flex flex-wrap gap-2">
          <legend className="sr-only">Pilih peran untuk melihat menunya</legend>
          {(Object.keys(ROLE_LABELS) as Role[]).map((value) => (
            <label
              key={value}
              className={`inline-flex min-h-touch min-w-touch cursor-pointer items-center gap-2 rounded-lg border-2 px-4 font-semibold ${
                role === value ? 'border-primary bg-primary-soft' : 'border-primary-soft'
              }`}
            >
              <input
                type="radio"
                name="peran"
                value={value}
                checked={role === value}
                onChange={() => onRoleChange(value)}
                className="h-5 w-5 accent-primary"
              />
              <span>{ROLE_LABELS[value]}</span>
            </label>
          ))}
        </fieldset>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="judul-warna">
        <h2 id="judul-warna" className="text-xl font-bold">
          Warna token
        </h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {TOKEN_NAMES.map((name) => (
            <li key={name} className="flex items-center gap-3 rounded-lg bg-surface p-3">
              <span className={`h-10 w-10 shrink-0 rounded-md border-2 border-text-muted ${SWATCH_CLASS[name]}`} />
              <code className="min-w-0">{name}</code>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="judul-tombol">
        <h2 id="judul-tombol" className="text-xl font-bold">
          Tombol
        </h2>
        <div className="flex flex-wrap gap-3">
          <Button>Simpan</Button>
          <Button variant="secondary">Batal</Button>
          <span className="inline-flex min-h-touch items-center rounded-full bg-accent-soft px-4 font-semibold text-accent">
            Peringkat 1
          </span>
        </div>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="judul-pesan">
        <h2 id="judul-pesan" className="text-xl font-bold">
          Pesan status
        </h2>
        <StatusMessage variant="success">Absen masuk tercatat pukul 06.45 WIB. Status: hadir.</StatusMessage>
        <StatusMessage variant="warning">Tidak ada internet. Absen tersimpan di HP dan dikirim otomatis saat online.</StatusMessage>
        <StatusMessage variant="danger">Lokasi di luar radius sekolah. Absen tidak tercatat.</StatusMessage>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="judul-tabel">
        <h2 id="judul-tabel" className="text-xl font-bold">
          Tabel berhalaman
        </h2>
        <DataTable caption="Contoh tabel siswa (60 baris)" columns={DEMO_COLUMNS} rows={DEMO_ROWS} rowKey={(row) => row.no} />
      </section>
    </div>
  );
}
