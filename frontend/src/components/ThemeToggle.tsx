// AGENTS.md bagian 5: tombol ganti mode terang/gelap secara manual. Ukuran 48×48 px (SDBM-UI-01).
import { useTheme } from '../theme/ThemeProvider';
import { Icon } from './icons';

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const label = theme === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      className="inline-flex min-h-touch min-w-touch items-center justify-center rounded-lg border-2 border-current transition-shadow hover:ring-2 hover:ring-current"
    >
      <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
    </button>
  );
}
