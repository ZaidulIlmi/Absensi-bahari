// S01 Halaman Masuk (C300 Tabel 3.4): SB9-F-08, SB9-F-09, SDBM-UI-01, SDBM-UI-03.
// Login dengan username atau NIP, lalu diarahkan ke beranda sesuai peran (≤ 2 detik).
import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { ApiError } from '../auth/api';
import { useAuth } from '../auth/AuthProvider';
import { useOffline } from '../offline/OfflineProvider';
import { Button, ButtonLink } from '../components/Button';
import { Icon } from '../components/icons';
import { Logo } from '../components/Logo';
import { INPUT_CLASS } from '../components/FormField';
import { StatusMessage } from '../components/StatusMessage';
import { ThemeToggle } from '../components/ThemeToggle';
import { SeaPauseButton, SeaWave, useSeaMotion } from '../components/Wave';
import { canAccess, homePathFor, type Role } from '../layout/navigation';


function targetAfterLogin(role: Role, from: unknown): string {
  return typeof from === 'string' && canAccess(role, from) ? from : homePathFor(role);
}

export function LoginPage() {
  const { user, login, notice } = useAuth();
  const { pack } = useOffline();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: unknown } | null)?.from;

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const sea = useSeaMotion();
  const [error, setError] = useState<string | null>(null);

  if (user && !busy) return <Navigate to={targetAfterLogin(user.role, from)} replace />;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const loggedIn = await login(username.trim(), password);
      navigate(targetAfterLogin(loggedIn.role, from), { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal: Terjadi kesalahan, coba lagi');
      setPassword('');
      setBusy(false);
    }
  }

  return (
    <div className="relative grid min-h-screen grid-rows-[auto_1fr] bg-background text-text lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:grid-rows-none">
      <div className="absolute right-3 top-3 z-10 flex gap-2 text-on-brand lg:text-primary">
        <SeaPauseButton motion={sea} />
        <ThemeToggle />
      </div>

      {/* D-55: panel sekolah. Di HP berupa pita atas, di layar lebar menjadi panel penuh di kiri. */}
      <section aria-label="SD Bahari Muhammadiyah 9" className="relative flex flex-col text-on-brand lg:bg-brand">
        <div className="flex flex-1 items-center gap-4 bg-brand px-5 pb-3 pr-[7.5rem] pt-5 lg:flex-col lg:items-start lg:justify-center lg:gap-6 lg:px-12 lg:py-16 xl:px-16">
          {/* D-13: logo resmi berbentuk oval tegak, tampil tanpa bingkai lingkaran. */}
          <Logo className="h-14 w-14 lg:h-40 lg:w-40" />
          <div className="min-w-0">
            <p className="text-base font-extrabold leading-tight min-[400px]:text-lg lg:text-4xl">SD Bahari Muhammadiyah 9</p>
            <p className="leading-tight lg:mt-2 lg:text-xl">Portal Kehadiran Guru &amp; Siswa</p>
          </div>
        </div>
        <SeaWave className="h-10 text-brand lg:hidden" paused={sea.paused} />
        <div className="absolute inset-y-0 left-full hidden w-20 text-brand lg:block xl:w-24">
          <SeaWave vertical paused={sea.paused} />
        </div>
      </section>

      <main id="isi" className="flex items-start justify-center bg-background px-5 pb-12 pt-2 lg:items-center lg:py-16 lg:pl-32 lg:pr-12">
        <div className="w-full max-w-md">
          <h1 className="page-title mb-6">Masuk</h1>
          <div className="flex flex-col gap-4">
            {notice && !error && <StatusMessage variant="warning">{notice}</StatusMessage>}
            {error && <StatusMessage variant="danger">{error}</StatusMessage>}

            <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate={false}>
              <div className="flex flex-col gap-1">
                <label htmlFor="username" className="font-semibold">
                  Username atau NIP
                </label>
                <input
                  id="username"
                  name="username"
                  className={INPUT_CLASS}
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  required
                  maxLength={80}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="password" className="font-semibold">
                  Kata sandi
                </label>
                <div className="flex gap-2">
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    className={INPUT_CLASS}
                    autoComplete="current-password"
                    required
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="inline-flex min-h-touch min-w-touch shrink-0 items-center justify-center rounded-lg border-2 border-primary text-primary transition-colors hover:bg-primary-soft"
                    aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    <Icon name={showPassword ? 'eye-off' : 'eye'} />
                  </button>
                </div>
              </div>

              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? 'Memproses…' : 'Masuk'}
              </Button>
            </form>

            <p className="text-text-muted">Lupa kata sandi? Hubungi Admin Tata Usaha.</p>
            {pack && (
              <div className="flex flex-col items-start gap-3 rounded-lg bg-sand p-4">
                <p>Tidak ada internet? Guru yang pernah masuk di HP ini tetap bisa absen.</p>
                <ButtonLink to="/absen-offline" variant="secondary">
                  Absen tanpa internet
                </ButtonLink>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
