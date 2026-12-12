// SDBM-UI-03: pesan status selalu warna + ikon + teks bahasa Indonesia.
// Hijau = berhasil, kuning = tersimpan sementara/peringatan, merah = gagal. Pink tidak dipakai di sini.
import type { ReactNode } from 'react';
import { Icon, type IconName } from './icons';

export type StatusVariant = 'success' | 'warning' | 'danger';

const VARIANTS: Record<StatusVariant, { className: string; role: 'status' | 'alert'; label: string; icon: IconName }> = {
  success: { className: 'text-success border-success', role: 'status', label: 'Berhasil', icon: 'success' },
  warning: { className: 'text-warning border-warning', role: 'status', label: 'Perhatian', icon: 'warning' },
  danger: { className: 'text-danger border-danger', role: 'alert', label: 'Gagal', icon: 'danger' },
};

interface StatusMessageProps {
  variant: StatusVariant;
  title?: string;
  children: ReactNode;
}

export function StatusMessage({ variant, title, children }: StatusMessageProps) {
  const style = VARIANTS[variant];
  // Pesan server sudah diawali "Gagal:"/"Berhasil:"; label tersembunyi tidak perlu dibacakan lagi.
  const hasPrefix = typeof children === 'string' && children.startsWith(`${style.label}:`);
  return (
    <div
      role={style.role}
      className={`flex items-start gap-3 rounded-lg border border-l-[6px] bg-surface p-4 text-base ${style.className}`}
    >
      {!title && !hasPrefix && <span className="sr-only">{style.label}: </span>}
      <Icon name={style.icon} className="mt-0.5 h-6 w-6 shrink-0" />
      <div className="min-w-0">
        {title && <p className="font-bold">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}
