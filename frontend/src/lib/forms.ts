// Aturan bersama formulir data master (F-05, F-06; C200 UC-06).
import { ApiError } from '../auth/api';

export const REQUIRED = 'Kolom ini wajib diisi'; // C200 UC-06 langkah 6c–6d
export const CHECK_FIELDS = 'Gagal: Periksa kembali kolom yang ditandai merah';
export const MAX_UPLOAD_BYTES = 1024 * 1024; // sama dengan batas server API-19

export type FieldErrors<F extends string> = Partial<Record<F, string>>;

/** Pesan di bawah kolom ditulis tanpa awalan "Gagal:" (sudah jelas dari warna + ikon). */
export function withoutPrefix(message: string): string {
  return message.replace(/^Gagal:\s*/, '');
}

/** Error server yang menyebut kolom (`field`) → pesan untuk kolom itu; selain itu kosong. */
export function fieldErrorFrom<F extends string>(err: unknown, fields: readonly F[]): FieldErrors<F> {
  if (err instanceof ApiError && err.field && (fields as readonly string[]).includes(err.field)) {
    return { [err.field]: withoutPrefix(err.message) } as FieldErrors<F>;
  }
  return {};
}

export function messageOf(err: unknown, fallback: string): string {
  return err instanceof ApiError ? err.message : fallback;
}
