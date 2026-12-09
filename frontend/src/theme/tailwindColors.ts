// AGENTS.md bagian 5: warna Tailwind hanya token → kelas seperti bg-primary, text-danger.
// Dipakai oleh tailwind.config.ts. Nilainya variabel CSS, jadi mode gelap cukup mengganti variabel.
import { TOKEN_NAMES } from './tokens';

export const tailwindColors: Record<string, string> = {
  transparent: 'transparent',
  current: 'currentColor',
  ...Object.fromEntries(TOKEN_NAMES.map((name) => [name, `var(--color-${name})`])),
};
