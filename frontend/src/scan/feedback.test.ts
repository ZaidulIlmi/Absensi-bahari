// F-12 (C200 UC-03 langkah 8 dan 6f): bunyi konfirmasi/peringatan dan getar saat memindai.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

function fakeAudio() {
  const oscillators: { frequency: { value: number }; start: ReturnType<typeof vi.fn> }[] = [];
  const resume = vi.fn(async () => undefined);
  class FakeContext {
    currentTime = 0;
    destination = {};
    resume = resume;
    createOscillator() {
      const osc = { type: '', frequency: { value: 0 }, connect: vi.fn((n: unknown) => n), start: vi.fn(), stop: vi.fn() };
      oscillators.push(osc);
      return osc;
    }
    createGain() {
      return { gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn((n: unknown) => n) };
    }
  }
  return { FakeContext, oscillators, resume };
}

beforeEach(() => vi.resetModules());
afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'vibrate');
});

describe('playFeedback', () => {
  it('berhasil: satu bip tinggi + getar pendek; peringatan: dua bip', async () => {
    const audio = fakeAudio();
    vi.stubGlobal('AudioContext', audio.FakeContext);
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: vibrate });
    const { playFeedback, unlockAudio } = await import('./feedback');
    unlockAudio();
    expect(audio.resume).toHaveBeenCalled();
    playFeedback('success');
    expect(audio.oscillators).toHaveLength(1);
    expect(audio.oscillators[0].frequency.value).toBeGreaterThan(900);
    expect(vibrate).toHaveBeenLastCalledWith([80]);
    playFeedback('warning');
    expect(audio.oscillators).toHaveLength(3);
    playFeedback('error');
    expect(audio.oscillators[3].frequency.value).toBeLessThan(300);
    expect(vibrate).toHaveBeenLastCalledWith([300]);
  });

  it('tanpa Web Audio dan tanpa getar tetap aman', async () => {
    vi.stubGlobal('AudioContext', undefined);
    const { playFeedback, unlockAudio } = await import('./feedback');
    expect(() => {
      unlockAudio();
      playFeedback('error');
    }).not.toThrow();
  });
});
