// Pengaturan sekolah (F-07; SB9-F-01 radius, SB9-F-02 ambang wajah, SB9-F-07 liveness).
// API-20 membaca, API-21 menyimpan. Admin TU mengubah; Kepala Sekolah hanya melihat (Tabel 3.7).
// Batas isian (mis. radius ≤ 100 m) dikirim server di `limits`, tidak ditulis di sini (AGENTS.md 6.2).
// Titik sekolah diisi manual, ditempel dari peta, atau dari GPS perangkat admin (D-39).
// Tutup otomatis sesi absensi siswa: aktif/mati dan jamnya (sesi yang lupa ditutup guru).
import { useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { Button } from '../components/Button';
import { FormField, SelectField } from '../components/FormField';
import { Icon } from '../components/icons';
import { CheckboxField, ReadOnlyNote } from '../components/MasterData';
import { StatusMessage } from '../components/StatusMessage';
import { formatDateTime, timeZoneLabel } from '../lib/format';
import { CHECK_FIELDS, fieldErrorFrom, messageOf, REQUIRED, type FieldErrors } from '../lib/forms';
import { useApiResource } from '../lib/useApiResource';

interface Limit {
  min: number;
  max: number;
}

type LimitKey = 'radius_m' | 'max_accuracy_m' | 'face_threshold' | 'liveness_threshold' | 'max_sync_age_hours';

export interface SchoolSettings {
  school_name: string;
  latitude: number;
  longitude: number;
  radius_m: number;
  max_accuracy_m: number;
  teacher_checkin_start: string;
  teacher_checkin_end: string;
  teacher_late_after: string;
  student_late_after: string;
  face_threshold: number;
  liveness_threshold: number;
  unscanned_default_status: string;
  max_sync_age_hours: number;
  timezone: string;
  session_auto_close_enabled: boolean;
  session_auto_close_time: string;
  updated_at: string;
  limits: Record<LimitKey, Limit>;
  timezones: { value: string; label: string }[];
}

type Field =
  | 'school_name'
  | 'latitude'
  | 'longitude'
  | LimitKey
  | 'teacher_checkin_start'
  | 'teacher_checkin_end'
  | 'teacher_late_after'
  | 'student_late_after'
  | 'timezone'
  | 'session_auto_close_time';

type Values = Record<Field, string>;

const FIELDS: Field[] = [
  'school_name',
  'latitude',
  'longitude',
  'radius_m',
  'max_accuracy_m',
  'teacher_checkin_start',
  'teacher_checkin_end',
  'teacher_late_after',
  'student_late_after',
  'face_threshold',
  'liveness_threshold',
  'max_sync_age_hours',
  'timezone',
];
const TIME_FIELDS: Field[] = ['teacher_checkin_start', 'teacher_checkin_end', 'teacher_late_after', 'student_late_after'];

// Nama di pesan, satuan, bilangan bulat? (sama dengan pesan server API-21).
const NUMBER_INFO: Record<LimitKey, { label: string; unit: string; whole: boolean; example: string }> = {
  radius_m: { label: 'Radius', unit: ' meter', whole: true, example: '100' },
  max_accuracy_m: { label: 'Batas akurasi GPS', unit: ' meter', whole: true, example: '50' },
  face_threshold: { label: 'Ambang kemiripan wajah', unit: '', whole: false, example: '0,60' },
  liveness_threshold: { label: 'Ambang liveness', unit: '', whole: false, example: '0,50' },
  max_sync_age_hours: { label: 'Batas umur absen offline', unit: ' jam', whole: true, example: '24' },
};

const STATUS_LABELS: Record<string, string> = { alpa: 'Alpa', hadir: 'Hadir', izin: 'Izin', sakit: 'Sakit' };
const LOAD_ERROR = 'Gagal: Pengaturan sekolah tidak bisa dimuat';
const NUMBER = /^-?\d+(\.\d+)?$/;
// "-7.2405, 112.7372" yang disalin dari Google Maps/OpenStreetMap (keduanya wajib bertitik desimal,
// agar "-7,2405" tetap dibaca sebagai satu angka berkoma).
const PASTED_POINT = /^\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** 0.6 → "0,60"; 100 → "100". */
function formatNumber(value: number, decimals: boolean): string {
  return decimals ? value.toFixed(2).replace('.', ',') : String(value);
}

function toValues(s: SchoolSettings): Values {
  return {
    school_name: s.school_name,
    latitude: String(s.latitude),
    longitude: String(s.longitude),
    radius_m: String(s.radius_m),
    max_accuracy_m: String(s.max_accuracy_m),
    teacher_checkin_start: s.teacher_checkin_start,
    teacher_checkin_end: s.teacher_checkin_end,
    teacher_late_after: s.teacher_late_after,
    student_late_after: s.student_late_after,
    face_threshold: formatNumber(s.face_threshold, true),
    liveness_threshold: formatNumber(s.liveness_threshold, true),
    max_sync_age_hours: String(s.max_sync_age_hours),
    timezone: s.timezone,
    session_auto_close_time: s.session_auto_close_time,
  };
}

/** Angka dari isian; koma desimal ("0,65") diterima. `null` = bukan angka. */
function parseNumber(text: string): number | null {
  const normalized = text.trim().replace(',', '.');
  return NUMBER.test(normalized) ? Number(normalized) : null;
}

function rangeHint(key: LimitKey, limit: Limit): string {
  const { unit, whole } = NUMBER_INFO[key];
  return `Antara ${formatNumber(limit.min, !whole)} dan ${formatNumber(limit.max, !whole)}${unit}.`;
}

type Body = Partial<Record<Field, string | number>> & { session_auto_close_enabled?: boolean };

/** Pemeriksaan di perangkat, sama dengan aturan API-21. Server tetap memeriksa ulang. */
function validate(
  values: Values,
  autoClose: boolean,
  limits: SchoolSettings['limits'],
): { errors: FieldErrors<Field>; body: Body | null } {
  const errors: FieldErrors<Field> = {};
  const body = {} as Body;
  for (const key of FIELDS) if (!values[key].trim()) errors[key] = REQUIRED;

  if (!errors.school_name) body.school_name = values.school_name.trim();
  for (const [key, label, bound, example] of [
    ['latitude', 'Lintang', 90, '-7.2185'],
    ['longitude', 'Bujur', 180, '112.7834'],
  ] as const) {
    if (errors[key]) continue;
    const n = parseNumber(values[key]);
    if (n === null) errors[key] = `Isi angka, mis. ${example}`;
    else if (Math.abs(n) > bound) errors[key] = `${label} harus antara -${bound} dan ${bound}`;
    else body[key] = n;
  }
  if (body.latitude === 0 && body.longitude === 0) {
    errors.latitude = 'Koordinat 0, 0 bukan lokasi sekolah. Isi titik sekolah yang benar';
  }
  for (const key of Object.keys(NUMBER_INFO) as LimitKey[]) {
    if (errors[key]) continue;
    const { label, unit, whole, example } = NUMBER_INFO[key];
    const n = parseNumber(values[key]);
    const limit = limits[key];
    if (n === null) errors[key] = `Isi angka, mis. ${example}`;
    else if (whole && !Number.isInteger(n)) errors[key] = `${label} harus bilangan bulat`;
    else if (n < limit.min || n > limit.max) {
      errors[key] = `${label} harus antara ${formatNumber(limit.min, !whole)} dan ${formatNumber(limit.max, !whole)}${unit}`;
    } else body[key] = n;
  }
  for (const key of TIME_FIELDS) {
    if (errors[key]) continue;
    if (!TIME.test(values[key])) errors[key] = 'Format jam harus JJ:MM, mis. 07:00';
    else body[key] = values[key];
  }
  const { teacher_checkin_start: start, teacher_checkin_end: end, teacher_late_after: late } = values;
  if (!errors.teacher_checkin_start && !errors.teacher_checkin_end && !(start < end)) {
    errors.teacher_checkin_end = 'Jam tutup absen guru harus setelah jam buka';
  } else if (!errors.teacher_late_after && !errors.teacher_checkin_end && !(start <= late && late <= end)) {
    errors.teacher_late_after = 'Batas terlambat guru harus di antara jam buka dan jam tutup absen';
  }
  if (!errors.timezone) body.timezone = values.timezone;
  // Jam tutup otomatis wajib benar hanya bila fitur aktif; bila mati, jam lama tetap disimpan server.
  body.session_auto_close_enabled = autoClose;
  if (TIME.test(values.session_auto_close_time)) body.session_auto_close_time = values.session_auto_close_time;
  else if (autoClose) {
    errors.session_auto_close_time = values.session_auto_close_time.trim() ? 'Format jam harus JJ:MM, mis. 17:00' : REQUIRED;
  }
  return { errors, body: Object.keys(errors).length === 0 ? body : null };
}

function mapLink(latitude: string, longitude: string): string | null {
  const lat = parseNumber(latitude);
  const lon = parseNumber(longitude);
  if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=18/${lat}/${lon}`;
}

type LocateNotice = { variant: 'success' | 'warning' | 'danger'; text: string } | null;

const GEO_ERRORS: Record<number, string> = {
  1: 'Gagal: Izin lokasi ditolak. Izinkan akses lokasi untuk situs ini di browser, atau isi koordinat manual.',
  2: 'Gagal: Lokasi tidak bisa dibaca. Pastikan GPS menyala, lalu coba lagi.',
  3: 'Gagal: Waktu mencari lokasi habis. Coba lagi di tempat terbuka.',
};

interface FormProps {
  settings: SchoolSettings;
  onSaved: (saved: SchoolSettings) => void;
}

function SettingsForm({ settings, onSaved }: FormProps) {
  const { request } = useAuth();
  const [values, setValues] = useState<Values>(() => toValues(settings));
  const [autoClose, setAutoClose] = useState(settings.session_auto_close_enabled);
  const [errors, setErrors] = useState<FieldErrors<Field>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState<LocateNotice>(null);
  const { limits } = settings;
  const zone = timeZoneLabel(values.timezone);

  const set = (key: Field) => (value: string) => {
    setErrors((e) => ({ ...e, [key]: undefined }));
    // Tempel "lintang, bujur" dari peta ke kolom Lintang → kedua kolom terisi.
    const pasted = key === 'latitude' ? PASTED_POINT.exec(value) : null;
    if (pasted) {
      setValues((v) => ({ ...v, latitude: pasted[1], longitude: pasted[2] }));
      setErrors((e) => ({ ...e, longitude: undefined }));
      return;
    }
    setValues((v) => ({ ...v, [key]: value }));
  };

  /** SB9-F-01: titik sekolah dari GPS HP admin yang sedang berada di sekolah. */
  function locateMe() {
    if (!('geolocation' in navigator) || !navigator.geolocation) {
      setNotice({ variant: 'danger', text: 'Gagal: Browser ini tidak mendukung lokasi. Isi koordinat manual.' });
      return;
    }
    setLocating(true);
    setNotice(null);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const latitude = String(Number(coords.latitude.toFixed(6)));
        const longitude = String(Number(coords.longitude.toFixed(6)));
        setValues((v) => ({ ...v, latitude, longitude }));
        setErrors((e) => ({ ...e, latitude: undefined, longitude: undefined }));
        const accuracy = Math.round(coords.accuracy);
        setNotice(
          accuracy > settings.max_accuracy_m
            ? {
                variant: 'warning',
                text: `Lokasi terbaca, tetapi akurasi ±${accuracy} m kurang tepat. Coba lagi di halaman sekolah yang terbuka, atau isi koordinat dari peta.`,
              }
            : {
                variant: 'success',
                text: `Lokasi terbaca (akurasi ±${accuracy} m). Periksa titiknya lewat "Lihat di peta", lalu simpan.`,
              },
        );
        setLocating(false);
      },
      (error) => {
        setNotice({ variant: 'danger', text: GEO_ERRORS[error.code] ?? GEO_ERRORS[2] });
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { errors: found, body } = validate(values, autoClose, limits);
    setErrors(found);
    if (!body) {
      setFormError(CHECK_FIELDS);
      return;
    }
    setFormError(null);
    setSaving(true);
    try {
      const saved = await request<SchoolSettings>('/admin/settings', { method: 'PUT', body });
      onSaved(saved);
    } catch (err) {
      setFormError(messageOf(err, 'Gagal: Pengaturan sekolah tidak bisa disimpan'));
      setErrors(fieldErrorFrom(err, [...FIELDS, 'session_auto_close_time']));
    } finally {
      setSaving(false);
    }
  }

  function reset() {
    setValues(toValues(settings));
    setAutoClose(settings.session_auto_close_enabled);
    setErrors({});
    setFormError(null);
    setNotice(null);
  }

  const link = mapLink(values.latitude, values.longitude);
  const numberField = (key: LimitKey, id: string, label: string, extraHint = '') => (
    <FormField
      id={id}
      label={label}
      value={values[key]}
      onChange={set(key)}
      error={errors[key]}
      hint={`${rangeHint(key, limits[key])}${extraHint}`}
      inputMode={NUMBER_INFO[key].whole ? 'numeric' : 'decimal'}
      autoComplete="off"
    />
  );
  const timeField = (key: Field, id: string, label: string) => (
    <FormField id={id} label={label} type="time" step={60} value={values[key]} onChange={set(key)} error={errors[key]} hint={`Waktu sekolah (${zone}).`} />
  );

  return (
    <form aria-label="Pengaturan sekolah" noValidate onSubmit={submit} className="flex flex-col gap-6">
      {formError && <StatusMessage variant="danger">{formError}</StatusMessage>}

      <section aria-labelledby="atur-bagian-lokasi" className="flex flex-col gap-4 rounded-xl border-2 border-primary-soft bg-surface p-4">
        <h2 id="atur-bagian-lokasi" className="text-xl font-bold">Lokasi sekolah</h2>
        <FormField id="atur-nama" label="Nama sekolah" value={values.school_name} onChange={set('school_name')} error={errors.school_name} />
        <div className="grid gap-4 md:grid-cols-2">
          <FormField
            id="atur-lintang"
            label="Lintang (latitude)"
            value={values.latitude}
            onChange={set('latitude')}
            error={errors.latitude}
            hint='Bisa tempel "-7.2185, 112.7834" dari Google Maps; bujur ikut terisi.'
            autoComplete="off"
          />
          <FormField
            id="atur-bujur"
            label="Bujur (longitude)"
            value={values.longitude}
            onChange={set('longitude')}
            error={errors.longitude}
            hint="Pakai titik untuk desimal, mis. 112.7834."
            autoComplete="off"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" onClick={locateMe} disabled={locating}>
            <Icon name="location" className="h-5 w-5" />
            {locating ? 'Mencari lokasi…' : 'Pakai lokasi saya sekarang'}
          </Button>
          {link && (
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-touch items-center font-semibold text-primary underline"
            >
              Lihat di peta (OpenStreetMap, tab baru)
            </a>
          )}
        </div>
        <p className="text-text-muted">
          Tekan "Pakai lokasi saya sekarang" saat berdiri di tengah halaman sekolah, atau salin titik dari peta.
        </p>
        {notice && <StatusMessage variant={notice.variant}>{notice.text}</StatusMessage>}
        <div className="grid gap-4 md:grid-cols-2">
          {numberField('radius_m', 'atur-radius', 'Radius absen (meter)', ' Guru hanya bisa absen di dalam radius ini.')}
          {numberField('max_accuracy_m', 'atur-akurasi', 'Batas akurasi GPS (meter)', ' Lokasi HP yang kurang akurat dari ini ditolak.')}
        </div>
      </section>

      <section aria-labelledby="atur-bagian-jam" className="flex flex-col gap-4 rounded-xl border-2 border-primary-soft bg-surface p-4">
        <h2 id="atur-bagian-jam" className="text-xl font-bold">Jam absen</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {timeField('teacher_checkin_start', 'atur-buka', 'Jam buka absen guru')}
          {timeField('teacher_checkin_end', 'atur-tutup', 'Jam tutup absen guru')}
          {timeField('teacher_late_after', 'atur-terlambat-guru', 'Guru terlambat setelah')}
          {timeField('student_late_after', 'atur-terlambat-siswa', 'Siswa terlambat setelah')}
        </div>
        <SelectField id="atur-zona" label="Zona waktu" value={values.timezone} onChange={set('timezone')} error={errors.timezone}>
          {settings.timezones.map((z) => (
            <option key={z.value} value={z.value}>
              {z.label}
            </option>
          ))}
        </SelectField>
        <p className="text-text-muted">
          Siswa yang tidak dipindai saat sesi ditutup dicatat{' '}
          <strong>{STATUS_LABELS[settings.unscanned_default_status] ?? settings.unscanned_default_status}</strong>.
        </p>
      </section>

      <section aria-labelledby="atur-bagian-tutup" className="flex flex-col gap-4 rounded-xl border-2 border-primary-soft bg-surface p-4">
        <h2 id="atur-bagian-tutup" className="text-xl font-bold">Tutup otomatis sesi absensi siswa</h2>
        <p className="text-text-muted">
          Bila guru lupa menutup sesi, sistem menutupnya pada jam ini. Siswa yang belum dipindai dicatat{' '}
          <strong>{STATUS_LABELS[settings.unscanned_default_status] ?? settings.unscanned_default_status}</strong>. Sesi
          hari sebelumnya yang masih terbuka langsung ditutup.
        </p>
        <CheckboxField
          label="Tutup sesi absensi siswa otomatis"
          checked={autoClose}
          onChange={(checked) => {
            setAutoClose(checked);
            setErrors((e) => ({ ...e, session_auto_close_time: undefined }));
          }}
        />
        <div className="grid gap-4 md:grid-cols-2">
          <FormField
            id="atur-tutup-otomatis"
            label="Jam tutup otomatis"
            type="time"
            step={60}
            value={values.session_auto_close_time}
            onChange={set('session_auto_close_time')}
            error={errors.session_auto_close_time}
            hint={`Waktu sekolah (${zone}).`}
            disabled={!autoClose}
          />
        </div>
      </section>

      <section aria-labelledby="atur-bagian-wajah" className="flex flex-col gap-4 rounded-xl border-2 border-primary-soft bg-surface p-4">
        <h2 id="atur-bagian-wajah" className="text-xl font-bold">Pengenalan wajah dan absen tanpa internet</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {numberField('face_threshold', 'atur-wajah', 'Ambang kemiripan wajah', ' Makin tinggi makin ketat.')}
          {numberField('liveness_threshold', 'atur-liveness', 'Ambang liveness', ' Menolak foto atau layar HP.')}
          {numberField('max_sync_age_hours', 'atur-offline', 'Batas umur absen offline (jam)', ' Absen tanpa internet harus terkirim sebelum lewat batas ini.')}
        </div>
      </section>

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={saving}>
          {saving ? 'Menyimpan…' : 'Simpan pengaturan'}
        </Button>
        <Button variant="secondary" onClick={reset} disabled={saving}>
          Kembalikan
        </Button>
      </div>
    </form>
  );
}

/** Kepala Sekolah: ringkasan baca saja (Tabel 3.7: R pengaturan sekolah). */
function SettingsSummary({ settings: s }: { settings: SchoolSettings }) {
  const zone = timeZoneLabel(s.timezone);
  const rows: [string, string][] = [
    ['Nama sekolah', s.school_name],
    ['Titik sekolah', `${s.latitude}, ${s.longitude}`],
    ['Radius absen', `${s.radius_m} meter`],
    ['Batas akurasi GPS', `±${s.max_accuracy_m} meter`],
    ['Jam absen guru', `${s.teacher_checkin_start}–${s.teacher_checkin_end} ${zone}`],
    ['Guru terlambat setelah', `${s.teacher_late_after} ${zone}`],
    ['Siswa terlambat setelah', `${s.student_late_after} ${zone}`],
    ['Ambang kemiripan wajah', formatNumber(s.face_threshold, true)],
    ['Ambang liveness', formatNumber(s.liveness_threshold, true)],
    ['Batas umur absen offline', `${s.max_sync_age_hours} jam`],
    ['Siswa tidak dipindai dicatat', STATUS_LABELS[s.unscanned_default_status] ?? s.unscanned_default_status],
    ['Tutup otomatis sesi siswa', s.session_auto_close_enabled ? `Aktif, jam ${s.session_auto_close_time} ${zone}` : 'Mati'],
  ];
  return (
    <dl className="grid gap-x-6 gap-y-3 rounded-xl border-2 border-primary-soft bg-surface p-4 md:grid-cols-[max-content_1fr]">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="font-semibold">{label}</dt>
          <dd className="break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SettingsPage() {
  const { user } = useAuth();
  const loaded = useApiResource<SchoolSettings>('/admin/settings', 0, LOAD_ERROR);
  const [settings, setSettings] = useState<SchoolSettings | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const current = settings ?? loaded.data;
  const canEdit = user?.role === 'admin';

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold">Pengaturan</h1>
        <p className="text-text-muted">
          Titik sekolah, radius, jam absen, dan ambang pengenalan wajah yang dipakai saat guru dan siswa absen.
        </p>
        {current && (
          <p className="text-text-muted">Terakhir diubah: {formatDateTime(current.updated_at, current.timezone)}</p>
        )}
      </header>
      {loaded.error && !current && <StatusMessage variant="danger">{loaded.error}</StatusMessage>}
      {loaded.loading && !current && <p className="text-text-muted">Memuat pengaturan…</p>}
      {message && <StatusMessage variant="success">{message}</StatusMessage>}
      {current &&
        (canEdit ? (
          // Formulir diisi ulang hanya bila pengaturan di server berubah (bukan saat dimuat ulang),
          // agar isian yang sedang diketik tidak hilang.
          <SettingsForm
            key={current.updated_at}
            settings={current}
            onSaved={(saved) => {
              setSettings(saved);
              setMessage('Berhasil: Pengaturan sekolah disimpan');
            }}
          />
        ) : (
          <>
            <ReadOnlyNote what="pengaturan sekolah" />
            <SettingsSummary settings={current} />
          </>
        ))}
    </div>
  );
}
