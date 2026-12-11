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
import { StatusMessage } from '../components/StatusMessage';
import { ThemeToggle } from '../components/ThemeToggle';
import { canAccess, homePathFor, type Role } from '../layout/navigation';

const INPUT_CLASS =
  'min-h-touch w-full rounded-lg border-2 border-text-muted bg-background px-4 text-base text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary';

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
    <div className="flex min-h-screen flex-col bg-background text-text">
      <div className="flex justify-end p-3 text-primary">
        <ThemeToggle />
      </div>
      <main id="isi" className="flex flex-1 items-start justify-center px-4 pb-10 sm:items-center">
        <div className="w-full max-w-md rounded-2xl border-2 border-primary-soft bg-surface p-6 shadow-sm sm:p-8">
          <div className="mb-6 flex flex-col items-center gap-3 text-center">
            {/* D-13: logo resmi berbentuk oval tegak, tampil tanpa bingkai lingkaran. */}
            <Logo className="h-28 w-28" />
            <div>
              <p className="text-lg font-bold text-primary">SD Bahari Muhammadiyah 9</p>
              <p className="text-text-muted">Sistem Informasi Kehadiran Terintegrasi</p>
            </div>
            <h1 className="text-2xl font-bold">Masuk</h1>
          </div>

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
                    className="inline-flex min-h-touch min-w-touch shrink-0 items-center justify-center rounded-lg border-2 border-primary text-primary"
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

            <p className="text-center text-text-muted">Lupa kata sandi? Hubungi Admin Tata Usaha.</p>
            {pack && (
              <div className="flex flex-col items-center gap-2 border-t-2 border-primary-soft pt-4 text-center">
                <p className="text-text-muted">Tidak ada internet? Guru yang pernah masuk di HP ini tetap bisa absen.</p>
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
