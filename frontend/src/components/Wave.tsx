// D-55: motif gelombang dari logo sekolah (lumba-lumba di atas ombak). Satu motif yang diulang:
// tepi bawah header, panel sekolah di halaman Masuk, dan tanda kecil di bawah judul halaman.
// Hiasan saja, jadi disembunyikan dari pembaca layar. Warna mengikuti `currentColor` (token).
export function Wave({ className = '', vertical = false }: { className?: string; vertical?: boolean }) {
  if (vertical) {
    // Tepi kanan panel (layar lebar): gelombang yang sama, diputar tegak.
    return (
      <svg
        aria-hidden="true"
        focusable="false"
        viewBox="0 0 24 1200"
        preserveAspectRatio="none"
        className={`block h-full ${className}`}
        fill="currentColor"
      >
        <path d="M0 0V1200H10C22 1125 22 1050 13 975C4 900 4 825 13 750C22 675 22 600 13 525C4 450 4 375 13 300C22 225 22 150 13 75C9 45 8 20 10 0Z" />
      </svg>
    );
  }
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 1200 24"
      preserveAspectRatio="none"
      className={`block w-full ${className}`}
      fill="currentColor"
    >
      <path d="M0 0H1200V10C1125 22 1050 22 975 13C900 4 825 4 750 13C675 22 600 22 525 13C450 4 375 4 300 13C225 22 150 22 75 13C45 9 20 8 0 10Z" />
    </svg>
  );
}
