// Format tampilan bahasa Indonesia. Server menyimpan waktu UTC (D-20); tampilan memakai zona sekolah.

const ZONE_LABELS: Record<string, string> = {
  'Asia/Jakarta': 'WIB',
  'Asia/Pontianak': 'WIB',
  'Asia/Makassar': 'WITA',
  'Asia/Jayapura': 'WIT',
};

export function timeZoneLabel(timeZone: string): string {
  return ZONE_LABELS[timeZone] ?? timeZone;
}

/** "2026-01-05T02:03:04Z" + Asia/Jakarta → "05/01/2026 09.03.04 WIB". */
export function formatDateTime(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('day')}/${get('month')}/${get('year')} ${get('hour')}.${get('minute')}.${get('second')} ${timeZoneLabel(timeZone)}`;
}

/** F-10: "2026-12-10T23:45:00Z" + Asia/Jakarta → "06.45 WIB". */
export function formatTime(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('hour')}.${get('minute')} ${timeZoneLabel(timeZone)}`;
}

/** F-10: tanggal sekolah "2026-12-11" → "Jumat, 11 Desember 2026" (tanpa geser zona). */
export function formatLongDate(day: string, withWeekday = true): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'UTC',
    ...(withWeekday ? { weekday: 'long' } : {}),
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

/** F-10: "06:00" → "06.00" (penulisan jam bahasa Indonesia). */
export function hhmm(value: string): string {
  return value.replace(':', '.');
}
