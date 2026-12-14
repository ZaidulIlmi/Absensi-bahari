// F-04: rincian log audit dalam bahasa Indonesia (SB9-NF-07: waktu, perangkat, akun).
import { describe, expect, it } from 'vitest';
import { describeDetail, isFailureAction } from './auditFormat';

describe('describeDetail', () => {
  it('login gagal: username, alasan, IP, perangkat', () => {
    expect(
      describeDetail({ username: 'pak.budi', reason: 'wrong_password', ip: '10.0.0.5', user_agent: 'Mozilla/5.0' }),
    ).toEqual([
      ['Username dicoba', 'pak.budi'],
      ['Alasan', 'kata sandi salah'],
      ['IP', '10.0.0.5'],
      ['Perangkat', 'Mozilla/5.0'],
    ]);
  });

  it('alasan lain diterjemahkan', () => {
    expect(describeDetail({ reason: 'unknown_user' })).toEqual([['Alasan', 'username/NBM tidak terdaftar']]);
    expect(describeDetail({ nip: '1234567' })).toEqual([['NBM', '1234567']]);
    expect(describeDetail({ reason: 'inactive' })).toEqual([['Alasan', 'akun nonaktif']]);
    expect(describeDetail({ reason: 'lainnya' })).toEqual([['Alasan', 'lainnya']]);
  });

  it('kunci tak dikenal tetap tampil; nilai objek dijadikan teks; kosong dilewati', () => {
    expect(describeDetail({ kelas: '4A', jumlah: 3, aktif: true, data: { a: 1 }, kosong: null, sementara: '' })).toEqual([
      ['kelas', '4A'],
      ['jumlah', '3'],
      ['aktif', 'ya'],
      ['data', '{"a":1}'],
    ]);
  });

  it('tanpa detail → daftar kosong', () => {
    expect(describeDetail(null)).toEqual([]);
  });

  it('teks lama', () => {
    expect(describeDetail({ teks: 'catatan lama' })).toEqual([['Catatan', 'catatan lama']]);
  });

  it('login diblokir: jenis kunci dan urutan penolakan diterjemahkan (D-57)', () => {
    expect(describeDetail({ username: 'tebak.tebak', scope: 'ip', attempts: 10, ip: '36.80.1.7' })).toEqual([
      ['Username dicoba', 'tebak.tebak'],
      ['Jenis kunci', 'seluruh jaringan (alamat IP)'],
      ['Penolakan ke', '10'],
      ['IP', '36.80.1.7'],
    ]);
    expect(describeDetail({ scope: 'account' })).toEqual([['Jenis kunci', 'akun ini (IP + username)']]);
    expect(describeDetail({ scope: 'lainnya' })).toEqual([['Jenis kunci', 'lainnya']]);
  });
});

describe('isFailureAction', () => {
  it('aksi gagal/diblokir ditandai', () => {
    expect(isFailureAction('login_failed')).toBe(true);
    expect(isFailureAction('login_blocked')).toBe(true);
    expect(isFailureAction('password_change_failed')).toBe(true);
    expect(isFailureAction('login_success')).toBe(false);
  });
});
