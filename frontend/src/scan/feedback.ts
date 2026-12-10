// Umpan balik pindai kartu (F-12; C200 UC-03 langkah 8 "centang hijau dan bunyi konfirmasi", 6f
// "nada peringatan"): bunyi pendek lewat Web Audio dan getar (bila HP mendukung). Tanpa berkas suara.
type Kind = 'success' | 'warning' | 'error';

const TONES: Record<Kind, { freq: number; ms: number; repeat: number }> = {
  success: { freq: 1046, ms: 120, repeat: 1 }, // satu "bip" tinggi
  warning: { freq: 660, ms: 140, repeat: 2 }, // dua bip sedang
  error: { freq: 220, ms: 400, repeat: 1 }, // satu nada rendah panjang
};

const VIBRATION: Record<Kind, number[]> = {
  success: [80],
  warning: [80, 80, 80],
  error: [300],
};

let context: AudioContext | null = null;

function audio(): AudioContext | null {
  if (context) return context;
  const Ctor = (globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
    ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    context = new Ctor();
  } catch {
    context = null;
  }
  return context;
}

/** Panggil dari klik pengguna ("Mulai Pindai"): peramban HP hanya mengizinkan suara setelah sentuhan. */
export function unlockAudio(): void {
  void audio()?.resume().catch(() => undefined);
}

export function playFeedback(kind: Kind): void {
  const tone = TONES[kind];
  const ctx = audio();
  if (ctx) {
    try {
      for (let i = 0; i < tone.repeat; i++) {
        const start = ctx.currentTime + i * (tone.ms / 1000 + 0.06);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = tone.freq;
        gain.gain.setValueAtTime(0.25, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + tone.ms / 1000);
        osc.connect(gain).connect(ctx.destination);
        osc.start(start);
        osc.stop(start + tone.ms / 1000);
      }
    } catch {
      // Suara gagal diputar: pesan di layar tetap tampil.
    }
  }
  try {
    navigator.vibrate?.(VIBRATION[kind]);
  } catch {
    // Getar tidak didukung.
  }
}
