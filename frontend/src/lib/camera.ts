// Pesan kesalahan kamera berbahasa Indonesia (SDBM-UI-03), dipakai kamera wajah (F-09/F-10) dan
// kamera pemindai kartu (F-12).
export const CAMERA_ERRORS: Record<string, string> = {
  NotAllowedError: 'Gagal: Izin kamera ditolak. Izinkan kamera untuk situs ini, lalu coba lagi.',
  SecurityError: 'Gagal: Izin kamera ditolak. Izinkan kamera untuk situs ini, lalu coba lagi.',
  NotFoundError: 'Gagal: Kamera tidak ditemukan di perangkat ini.',
  OverconstrainedError: 'Gagal: Kamera tidak ditemukan di perangkat ini.',
  NotReadableError: 'Gagal: Kamera sedang dipakai aplikasi lain. Tutup aplikasi itu, lalu coba lagi.',
};

export const CAMERA_UNSUPPORTED = 'Gagal: Kamera hanya bisa dipakai lewat HTTPS atau di peramban yang mendukung kamera.';

export function cameraErrorMessage(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  return CAMERA_ERRORS[name] ?? 'Gagal: Kamera tidak bisa dinyalakan. Coba lagi.';
}
