// AGENTS.md bagian 5: logo sekolah di header dan S01.
// File logo disimpan di src/assets/logo-sd-bahari.png. Selama file belum ada, tampil pengganti "SDBM9".
const LOGO_LABEL = 'Logo SD Bahari Muhammadiyah 9';

// import.meta.glob tidak gagal bila file belum ada; hasilnya objek kosong.
const logoFiles = import.meta.glob<string>('../assets/logo-sd-bahari.png', { eager: true, import: 'default' });
const logoSrc: string | undefined = Object.values(logoFiles)[0];

interface LogoViewProps {
  src: string | undefined;
  className?: string;
}

export function LogoView({ src, className = 'h-12 w-12' }: LogoViewProps) {
  if (src) {
    return <img src={src} alt={LOGO_LABEL} className={`${className} shrink-0 object-contain`} />;
  }
  return (
    <span
      role="img"
      aria-label={LOGO_LABEL}
      className={`${className} inline-flex shrink-0 flex-col items-center justify-center rounded-full bg-on-primary text-base font-bold leading-none text-primary`}
    >
      <span>SD</span>
      <span>BM9</span>
    </span>
  );
}

export function Logo({ className }: { className?: string }) {
  return <LogoView src={logoSrc} className={className} />;
}
