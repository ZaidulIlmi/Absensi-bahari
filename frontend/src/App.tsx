// Akar aplikasi: tema, router, kerangka tampilan.
// Peran sementara dipilih di halaman pratinjau; mulai F-03 peran diambil dari token login.
import { useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { AppShell } from './layout/AppShell';
import { ALL_NAV_ITEMS, type Role } from './layout/navigation';
import { NotFoundPage, PlaceholderPage } from './pages/PlaceholderPage';
import { PreviewPage } from './pages/PreviewPage';
import { ThemeProvider } from './theme/ThemeProvider';

function App() {
  const [role, setRole] = useState<Role>('admin');

  return (
    <ThemeProvider>
      <BrowserRouter>
        <AppShell role={role}>
          <Routes>
            <Route path="/" element={<PreviewPage role={role} onRoleChange={setRole} />} />
            {ALL_NAV_ITEMS.map((item) => (
              <Route key={item.to} path={item.to} element={<PlaceholderPage item={item} />} />
            ))}
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </AppShell>
      </BrowserRouter>
    </ThemeProvider>
  );
}

export default App;
