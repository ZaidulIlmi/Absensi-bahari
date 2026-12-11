// Akar aplikasi: tema, status login, router.
// F-03: semua halaman wajib login (S01 di /masuk), beranda dan halaman dibatasi per peran (SB9-C-01).
import { useState, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AuthProvider, useAuth } from './auth/AuthProvider';
import { RequireAuth, RequireRole } from './auth/guards';
import { AppShell } from './layout/AppShell';
import { ALL_NAV_ITEMS, homePathFor, type Role } from './layout/navigation';
import { AccountPage } from './pages/AccountPage';
import { AuditLogPage } from './pages/AuditLogPage';
import { ClassRecapPage } from './pages/ClassRecapPage';
import { DashboardPage } from './pages/DashboardPage';
import { DataMasterPage } from './pages/DataMasterPage';
import { FaceEnrollPage } from './pages/FaceEnrollPage';
import { LoginPage } from './pages/LoginPage';
import { OfflineCheckInPage } from './pages/OfflineCheckInPage';
import { NotFoundPage, PlaceholderPage } from './pages/PlaceholderPage';
import { PreviewPage } from './pages/PreviewPage';
import { QrCardsPage } from './pages/QrCardsPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { StudentScanPage } from './pages/StudentScanPage';
import { TeacherCheckInPage } from './pages/TeacherCheckInPage';
import { TeacherHistoryPage } from './pages/TeacherHistoryPage';
import { TeacherHomePage } from './pages/TeacherHomePage';
import { OfflineProvider } from './offline/OfflineProvider';
import { ThemeProvider } from './theme/ThemeProvider';

// Halaman yang sudah dibangun; menu lain masih memakai PlaceholderPage.
const PAGES: Record<string, ReactNode> = {
  '/akun': <AccountPage />,
  '/log-audit': <AuditLogPage />, // F-04
  '/data-master': <DataMasterPage />, // F-05 guru, F-06 kelas dan siswa
  '/pengaturan': <SettingsPage />, // F-07
  '/guru/wajah': <FaceEnrollPage />, // F-09
  '/guru': <TeacherHomePage />, // F-10 S02
  '/guru/absen': <TeacherCheckInPage />, // F-10 S03
  '/guru/riwayat': <TeacherHistoryPage />, // F-10
  '/guru/pindai': <StudentScanPage />, // F-12 S04
  '/kartu-qr': <QrCardsPage />, // F-13 S07
  '/laporan': <ReportsPage />, // F-14 S08
  '/guru/rekap': <ClassRecapPage />, // F-14 rekap kelas wali
  '/dashboard': <DashboardPage />, // F-15 S05
};

function HomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={user ? homePathFor(user.role) : '/masuk'} replace />;
}

/** Pratinjau tema dan komponen (F-01, D-15): tanpa login, tanpa data asli. */
function PreviewRoute() {
  const [role, setRole] = useState<Role>('admin');
  return (
    <AppShell role={role}>
      <PreviewPage role={role} onRoleChange={setRole} />
    </AppShell>
  );
}

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <OfflineProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/masuk" element={<LoginPage />} />
            <Route path="/pratinjau" element={<PreviewRoute />} />
            <Route path="/absen-offline" element={<OfflineCheckInPage />} />
            <Route element={<RequireAuth />}>
              <Route index element={<HomeRedirect />} />
              {ALL_NAV_ITEMS.map((item) => (
                <Route
                  key={item.to}
                  path={item.to}
                  element={
                    <RequireRole path={item.to}>
                      {PAGES[item.to] ?? <PlaceholderPage item={item} />}
                    </RequireRole>
                  }
                />
              ))}
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </BrowserRouter>
        </OfflineProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
