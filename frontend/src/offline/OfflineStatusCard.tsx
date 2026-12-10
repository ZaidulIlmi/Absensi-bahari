// Status absen tanpa internet di S02 (F-11; SB9-NF-07, SDBM-UI-03): siap/menyiapkan, antrean yang
// menunggu dikirim, dan hasil sinkronisasi terakhir (diterima hijau, ditolak merah dengan alasan).
import { StatusMessage } from '../components/StatusMessage';
import { formatLongDate } from '../lib/format';
import { useOffline } from './OfflineProvider';
import { schoolClock } from './pack';

export function OfflineStatusCard() {
  const { pack, status, message, pending, notices } = useOffline();
  const until = pack ? formatLongDate(schoolClock(new Date(pack.expiresAt), pack.settings.timezone).date) : '';
  return (
    <section aria-labelledby="absen-offline" className="flex flex-col gap-3 rounded-xl border-2 border-primary-soft bg-surface p-4">
      <h2 id="absen-offline" className="text-xl font-bold">
        Absen tanpa internet
      </h2>
      {status === 'preparing' && (
        <p aria-live="polite" className="text-text-muted">
          Menyiapkan absen tanpa internet (mengunduh data wajah dan model ±41 MB, sekali saja)…
        </p>
      )}
      {status === 'ready' && pack && <StatusMessage variant="success">{`Siap dipakai tanpa internet sampai ${until}.`}</StatusMessage>}
      {status === 'unavailable' && message && <StatusMessage variant="warning">{message}</StatusMessage>}
      {status === 'error' && message && <StatusMessage variant="danger">{message}</StatusMessage>}
      {pending > 0 && (
        <StatusMessage variant="warning">{`${pending} absen tanpa internet menunggu dikirim. Akan dikirim otomatis saat online.`}</StatusMessage>
      )}
      {notices.map((n) =>
        n.result === 'rejected' ? (
          <StatusMessage key={n.client_event_id} variant="danger">
            {`Absen tanpa internet ${n.date ? formatLongDate(n.date, false) : ''} ditolak: ${n.message.replace(/^Gagal:\s*/, '')}`}
          </StatusMessage>
        ) : n.result === 'accepted' ? (
          <StatusMessage key={n.client_event_id} variant="success">
            {n.message}
          </StatusMessage>
        ) : null,
      )}
    </section>
  );
}
