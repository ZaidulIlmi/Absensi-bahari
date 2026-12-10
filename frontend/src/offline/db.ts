// Penyimpanan absen tanpa internet di HP (F-11; SB9-NF-05, SB9-NF-07): IndexedDB lewat Dexie.
// - pack: paket offline terakhir (kunci AES tidak bisa diekspor, embedding tetap terenkripsi);
// - queue: absen yang menunggu dikirim (API-30);
// - notices: hasil sinkronisasi terakhir untuk ditampilkan ke guru.
// F-12 (SB9-F-03, D-46):
// - scanBundles: daftar siswa per sesi kelas dengan hash kode kartu (bukan kode asli);
// - scanQueue: pindaian kartu yang menunggu dikirim (API-36).
import Dexie, { type Table } from 'dexie';
import type { StoredBundle } from '../scan/bundle';
import type { QueuedScan } from '../scan/scanQueue';
import type { StoredPack } from './pack';
import type { QueuedEvent, SyncNotice } from './queue';

class OfflineDb extends Dexie {
  pack!: Table<StoredPack, string>;
  queue!: Table<QueuedEvent, string>;
  notices!: Table<SyncNotice, string>;
  scanBundles!: Table<StoredBundle, number>;
  scanQueue!: Table<QueuedScan, string>;

  constructor() {
    super('sb9-offline');
    this.version(1).stores({ pack: 'id', queue: 'client_event_id, date', notices: 'client_event_id, at' });
    this.version(2).stores({ scanBundles: 'sessionId, date', scanQueue: 'client_event_id, sessionId' });
  }
}

export const offlineDb = new OfflineDb();

/** Dipanggil saat guru menekan "Keluar": paket, antrean, pemberitahuan, dan data pindai dihapus dari HP. */
export async function clearOfflineData(): Promise<void> {
  await Promise.all([
    offlineDb.pack.clear(),
    offlineDb.queue.clear(),
    offlineDb.notices.clear(),
    offlineDb.scanBundles.clear(),
    offlineDb.scanQueue.clear(),
  ]);
}
