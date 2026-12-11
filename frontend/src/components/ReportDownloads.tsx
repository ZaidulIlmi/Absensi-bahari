// F-14 (SB9-F-05, SDBM-UI-05): tombol "Unduh Excel" / "Unduh PDF" + pesan hasil. Unduh ≤ 2 klik
// dari menu karena laporan langsung tampil dengan periode bawaan.
import type { ExportFormat } from '../lib/reports';
import type { DownloadState } from '../lib/useFileDownload';
import { Button } from './Button';
import { StatusMessage } from './StatusMessage';

interface ReportDownloadsProps extends DownloadState {
  disabled: boolean;
  onDownload: (format: ExportFormat) => void;
}

export function ReportDownloads({ disabled, onDownload, busy, result }: ReportDownloadsProps) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => onDownload('xlsx')} disabled={disabled || busy !== null}>
          {busy === 'xlsx' ? 'Menyiapkan Excel…' : 'Unduh Excel'}
        </Button>
        <Button variant="secondary" onClick={() => onDownload('pdf')} disabled={disabled || busy !== null}>
          {busy === 'pdf' ? 'Menyiapkan PDF…' : 'Unduh PDF'}
        </Button>
      </div>
      {result && <StatusMessage variant={result.variant}>{result.text}</StatusMessage>}
    </div>
  );
}

/** Ringkasan angka sebagai daftar chip (warna + teks, SDBM-UI-03). */
export function SummaryChips({ label, items }: { label: string; items: { text: string; className: string }[] }) {
  return (
    <ul aria-label={label} className="flex flex-wrap gap-2">
      {items.map((item) => (
        <li
          key={item.text}
          className={`rounded-full border-2 border-primary-soft bg-surface px-3 py-1 font-semibold ${item.className}`}
        >
          {item.text}
        </li>
      ))}
    </ul>
  );
}
