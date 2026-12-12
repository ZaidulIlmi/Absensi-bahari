// Ikon garis sederhana. Warna mengikuti teks (currentColor), jadi otomatis ikut token tema.
import type { SVGProps } from 'react';

export type IconName =
  | 'success'
  | 'warning'
  | 'danger'
  | 'sun'
  | 'moon'
  | 'menu'
  | 'close'
  | 'eye'
  | 'eye-off'
  | 'logout'
  | 'location'
  | 'camera'
  | 'users'
  | 'student'
  | 'calendar'
  | 'chevron-right'
  | 'pause'
  | 'play';

const PATHS: Record<IconName, string[]> = {
  success: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'm8 12.5 2.5 2.5L16 9.5'],
  warning: ['M12 3.5 2.5 20h19L12 3.5Z', 'M12 10v4.5', 'M12 17.5h.01'],
  danger: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'm9 9 6 6', 'm15 9-6 6'],
  sun: [
    'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
    'M12 2v2',
    'M12 20v2',
    'm4.9 4.9 1.4 1.4',
    'm17.7 17.7 1.4 1.4',
    'M2 12h2',
    'M20 12h2',
    'm4.9 19.1 1.4-1.4',
    'm17.7 6.3 1.4-1.4',
  ],
  moon: ['M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z'],
  menu: ['M4 6h16', 'M4 12h16', 'M4 18h16'],
  close: ['M6 6l12 12', 'M18 6 6 18'],
  eye: ['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z'],
  'eye-off': [
    'M9.9 5.2A9.8 9.8 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-2.4 3.4',
    'M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.6 9.6 0 0 0 5.4-1.6',
    'M9.9 9.9a3 3 0 0 0 4.2 4.2',
    'm3 3 18 18',
  ],
  logout: ['M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3', 'M10 17l-5-5 5-5', 'M5 12h11'],
  // F-07: penanda lokasi (tombol "Pakai lokasi saya sekarang").
  location: ['M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z', 'M12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z'],
  // F-09: kamera (tombol "Nyalakan kamera").
  camera: ['M4 8h3l2-3h6l2 3h3v11H4Z', 'M12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z'],
  // F-15: kartu ringkasan dashboard (guru, siswa, sesi) dan tautan aksi cepat.
  users: ['M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z', 'M2 21v-1a6 6 0 0 1 12 0v1', 'M16 3.5a4 4 0 0 1 0 7', 'M22 21v-1a6 6 0 0 0-4-5.6'],
  student: ['M2 9l10-5 10 5-10 5-10-5Z', 'M6 11v5c3 2.5 9 2.5 12 0v-5', 'M22 9v6'],
  calendar: ['M4 6h16v14H4Z', 'M4 10h16', 'M8 3v4', 'M16 3v4'],
  'chevron-right': ['m9 6 6 6-6 6'],
  // D-55: tombol hentikan/gerakkan ombak di halaman Masuk.
  pause: ['M9 5v14', 'M15 5v14'],
  play: ['M7 4.5v15l12.5-7.5L7 4.5Z'],
};

interface IconProps extends SVGProps<SVGSVGElement> {
  name: IconName;
}

/** Ikon dekoratif: selalu aria-hidden; arti harus ditulis sebagai teks di sebelahnya (SDBM-UI-03). */
export function Icon({ name, className = 'h-6 w-6', ...rest }: IconProps) {
  return (
    <svg
      data-icon={name}
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...rest}
    >
      {PATHS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
