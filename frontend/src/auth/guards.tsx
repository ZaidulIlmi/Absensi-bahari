// F-03 (SB9-C-01): penjaga rute di frontend. Hanya kenyamanan tampilan; server tetap memeriksa.
import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { AppShell } from '../layout/AppShell';
import { canAccess } from '../layout/navigation';
import { useOffline } from '../offline/OfflineProvider';
import { ForbiddenPage } from '../pages/PlaceholderPage';
import { useAuth } from './AuthProvider';

/** Belum login → S01, sambil mengingat halaman yang diminta. */
export function RequireAuth() {
  const { user } = useAuth();
  const { signOut } = useOffline();
  const location = useLocation();
  if (!user) return <Navigate to="/masuk" replace state={{ from: location.pathname }} />;
  // F-11: "Keluar" mencoba mengirim antrean, menghapus data offline dari HP, lalu keluar.
  return (
    <AppShell role={user.role} userName={user.full_name} onLogout={() => void signOut()}>
      <Outlet />
    </AppShell>
  );
}

/** Halaman yang tidak ada di menu peran pengguna → "Akses ditolak". */
export function RequireRole({ path, children }: { path: string; children: ReactNode }) {
  const { user } = useAuth();
  if (!user || !canAccess(user.role, path)) return <ForbiddenPage />;
  return <>{children}</>;
}
