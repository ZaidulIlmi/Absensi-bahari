// F-03: penyimpanan sesi login di perangkat (localStorage dengan try/catch, AGENTS.md 5).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { adminUser, karyawanUser } from '../test/fetchMock';
import { AUTH_STORAGE_KEY, clearSession, loadSession, saveSession } from './session';

afterEach(() => vi.restoreAllMocks());

describe('sesi tersimpan', () => {
  it('simpan lalu baca kembali', () => {
    const session = { token: 't', expiresAt: Date.now() + 60_000, user: adminUser };
    saveSession(session);
    expect(loadSession()).toEqual(session);
  });

  it('peran Karyawan dikenali (D-58)', () => {
    const session = { token: 't', expiresAt: Date.now() + 60_000, user: karyawanUser };
    saveSession(session);
    expect(loadSession()).toEqual(session);
  });

  it('sesi yang sudah kedaluwarsa dibuang', () => {
    saveSession({ token: 't', expiresAt: Date.now() - 1, user: adminUser });
    expect(loadSession()).toBeNull();
    expect(window.localStorage.getItem(AUTH_STORAGE_KEY)).toBeNull();
  });

  it('isi rusak atau peran tak dikenal dianggap tidak ada', () => {
    window.localStorage.setItem(AUTH_STORAGE_KEY, '{rusak');
    expect(loadSession()).toBeNull();
    window.localStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({ token: 't', expiresAt: Date.now() + 1000, user: { ...adminUser, role: 'siswa' } }),
    );
    expect(loadSession()).toBeNull();
  });

  it('hapus sesi', () => {
    saveSession({ token: 't', expiresAt: Date.now() + 60_000, user: adminUser });
    clearSession();
    expect(loadSession()).toBeNull();
  });

  it('localStorage diblokir tidak membuat aplikasi rusak', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('diblokir');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('diblokir');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('diblokir');
    });
    expect(() => saveSession({ token: 't', expiresAt: Date.now() + 1000, user: adminUser })).not.toThrow();
    expect(loadSession()).toBeNull();
    expect(() => clearSession()).not.toThrow();
  });
});
