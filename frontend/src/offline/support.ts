// F-19 (SB9-NF-15, D-53): absen tanpa internet memakai onnxruntime-web versi WebAssembly SIMD
// (ort-wasm-simd-threaded.wasm). SIMD ada di Chrome 91+, Firefox 89+, Safari/iOS 16.4+.
// HP yang belum mendukung tetap bisa absen online (wajah dicek di server); paket offline tidak diunduh.

// Modul wasm terkecil yang memakai instruksi SIMD (i8x16.splat + i8x16.popcnt), sama dengan
// deteksi fitur "simd" dari pustaka wasm-feature-detect.
const SIMD_PROBE = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11,
]);

export const OFFLINE_UNSUPPORTED_MESSAGE =
  'HP ini belum bisa absen tanpa internet (perlu iOS 16.4 atau lebih baru, atau Chrome versi terbaru). Absen saat ada internet tetap bisa.';

/** SB9-NF-15: apakah peramban ini bisa menjalankan model wajah tanpa internet. */
export function supportsOfflineFace(): boolean {
  try {
    return typeof WebAssembly === 'object' && WebAssembly.validate(SIMD_PROBE);
  } catch {
    return false;
  }
}
