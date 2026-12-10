// Halaman absen tanpa internet yang bisa dibuka tanpa login (F-11, D-45): untuk guru yang sudah
// pernah masuk di HP ini (paket offline tersimpan) tetapi sesinya habis saat tidak ada internet.
// Data dikirim setelah guru masuk lagi saat online; server mengecek ulang semuanya.
import { Link } from 'react-router';
import { Logo } from '../components/Logo';
import { ThemeToggle } from '../components/ThemeToggle';
import { OfflineCheckIn } from './OfflineCheckIn';

export function OfflineCheckInPage() {
  return (
    <div className="min-h-screen bg-background text-text">
      <header className="bg-primary text-on-primary">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-2">
          <Logo />
          <p className="flex-1 font-bold">SD Bahari Muhammadiyah 9</p>
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto flex max-w-3xl flex-col gap-6 p-4">
        <h1 className="text-2xl font-bold">Absen Masuk Tanpa Internet</h1>
        <OfflineCheckIn />
        <Link to="/masuk" className="inline-flex min-h-touch items-center font-semibold text-primary underline">
          Kembali ke halaman masuk
        </Link>
      </main>
    </div>
  );
}
