// Potongan tampilan bersama layar S06 Data Master (F-05 guru, F-06 kelas dan siswa).
// SDBM-UI-01 (≥ 48 px), SDBM-UI-03 (warna + ikon + teks), warna hanya dari token.
import type { ReactNode } from 'react';
import { Button } from './Button';
import { Icon } from './icons';
import { Note } from './Note';

/** Chip status: "Aktif" biru muda / "Nonaktif" bergaris abu. */
export function ActiveBadge({ active }: { active: boolean }) {
  return active ? (
    <span className="whitespace-nowrap rounded-full bg-primary-soft px-3 py-1 font-semibold text-primary">Aktif</span>
  ) : (
    <span className="whitespace-nowrap rounded-full border-2 border-text-muted px-3 py-1 font-semibold text-text-muted">
      Nonaktif
    </span>
  );
}

/** Tombol "Ubah" dan "Hapus" di baris tabel, dengan label pembaca layar yang menyebut datanya. */
export function RowActions({ label, onEdit, onDelete }: { label: string; onEdit: () => void; onDelete: () => void }) {
  return (
    <div className="flex gap-2">
      <Button variant="secondary" aria-label={`Ubah ${label}`} onClick={onEdit}>
        Ubah
      </Button>
      <Button variant="danger" aria-label={`Hapus ${label}`} onClick={onDelete}>
        Hapus
      </Button>
    </div>
  );
}

/** Keterangan untuk Kepala Sekolah (Tabel 3.7 C300: baca saja). */
export function ReadOnlyNote({ what }: { what: string }) {
  return <Note icon="eye">Mode baca saja: hanya Admin TU yang bisa mengubah data {what}.</Note>;
}

export function CheckboxField({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-touch items-center gap-3 self-start font-semibold">
      <input
        type="checkbox"
        className="h-6 w-6 shrink-0 accent-primary"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}

/** Petunjuk statis berwarna kuning (bukan pesan status yang dibacakan): ikon + "Perhatian:" + teks. */
export function WarningHint({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2">
      <Icon name="warning" className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
      <span>
        <span className="font-semibold">Perhatian:</span> {children}
      </span>
    </p>
  );
}
