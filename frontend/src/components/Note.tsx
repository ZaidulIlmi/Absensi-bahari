// D-55: catatan keterangan (bukan pesan status) berlatar pasir. Pasir = "keterangan", supaya tidak
// tertukar dengan hijau/kuning/merah milik pesan status (SDBM-UI-03).
import type { ReactNode } from 'react';
import { Icon, type IconName } from './icons';

export function Note({ icon, children }: { icon?: IconName; children: ReactNode }) {
  return (
    <p className="flex items-start gap-3 rounded-lg bg-sand px-4 py-3 text-text">
      {icon && <Icon name={icon} className="mt-0.5 h-5 w-5 shrink-0 text-primary" />}
      <span className="min-w-0">{children}</span>
    </p>
  );
}
