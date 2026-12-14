// Akun Saya (F-03): profil (API-02) dan ganti kata sandi sendiri (API-03). SB9-F-08, SB9-NF-08.
import { useState, type FormEvent } from 'react';
import { ApiError } from '../auth/api';
import { useAuth } from '../auth/AuthProvider';
import { Button } from '../components/Button';
import { StatusMessage } from '../components/StatusMessage';
import { ROLE_LABELS } from '../layout/navigation';

// Sama dengan backend app/core/security.py
const MIN_PASSWORD_LENGTH = 8;

const INPUT_CLASS =
  'min-h-touch w-full rounded-lg border-2 border-text-muted bg-background px-4 text-base text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary';

type Status = { variant: 'success' | 'danger'; text: string } | null;

export function AccountPage() {
  const { user, request } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>(null);

  if (!user) return null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (next.length < MIN_PASSWORD_LENGTH) {
      setStatus({ variant: 'danger', text: `Gagal: Kata sandi baru minimal ${MIN_PASSWORD_LENGTH} karakter` });
      return;
    }
    if (next !== confirm) {
      setStatus({ variant: 'danger', text: 'Gagal: Ulangan kata sandi baru tidak sama' });
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      const result = await request<{ message: string }>('/auth/change-password', {
        method: 'POST',
        body: { current_password: current, new_password: next },
      });
      setStatus({ variant: 'success', text: result.message });
      setCurrent('');
      setNext('');
      setConfirm('');
    } catch (err) {
      setStatus({ variant: 'danger', text: err instanceof ApiError ? err.message : 'Gagal: Terjadi kesalahan' });
    } finally {
      setBusy(false);
    }
  }

  const profile: [string, string][] = [
    ['Nama', user.full_name],
    ['Username', user.username],
    ['Peran', ROLE_LABELS[user.role]],
  ];
  // D-58: nomor induk ditampilkan sebagai NBM (Nomor Baku Muhammadiyah); kolom API tetap `nip`.
  if (user.nip) profile.push(['NBM', user.nip]);

  return (
    <div className="flex max-w-xl flex-col gap-6">
      <h1 className="page-title">Akun Saya</h1>

      <section aria-labelledby="judul-profil" className="rounded-xl border border-line bg-surface p-4">
        <h2 id="judul-profil" className="mb-2 text-xl font-bold">
          Profil
        </h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          {profile.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-text-muted">{label}</dt>
              <dd className="font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="judul-sandi" className="flex flex-col gap-4">
        <h2 id="judul-sandi" className="text-xl font-bold">
          Ganti kata sandi
        </h2>
        {status && <StatusMessage variant={status.variant}>{status.text}</StatusMessage>}
        <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
          {(
            [
              ['sandi-lama', 'Kata sandi lama', current, setCurrent, 'current-password'],
              ['sandi-baru', 'Kata sandi baru', next, setNext, 'new-password'],
              ['sandi-ulang', 'Ulangi kata sandi baru', confirm, setConfirm, 'new-password'],
            ] as const
          ).map(([id, label, value, setValue, autoComplete]) => (
            <div key={id} className="flex flex-col gap-1">
              <label htmlFor={id} className="font-semibold">
                {label}
              </label>
              <input
                id={id}
                type="password"
                className={INPUT_CLASS}
                autoComplete={autoComplete}
                required
                maxLength={128}
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
            </div>
          ))}
          <p className="text-text-muted">Minimal {MIN_PASSWORD_LENGTH} karakter dan berbeda dari kata sandi lama.</p>
          <Button type="submit" disabled={busy} className="self-start">
            {busy ? 'Menyimpan…' : 'Simpan kata sandi'}
          </Button>
        </form>
      </section>
    </div>
  );
}
