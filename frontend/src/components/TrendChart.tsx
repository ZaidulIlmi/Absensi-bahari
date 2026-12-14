// F-15 (SB9-F-05): grafik garis % kehadiran harian guru, karyawan (D-60), dan siswa satu bulan (Recharts).
// Warna dari token tema aktif (trendColors); garis siswa putus-putus dan karyawan titik-titik agar tidak
// hanya dibedakan warna. Garis karyawan hanya muncul bila ada karyawan yang dihitung bulan itu.
// Dimuat terpisah (React.lazy) agar Recharts tidak ikut diunduh di layar lain. Tanpa animasi: angka
// langsung tampil utuh dan tidak mengganggu pengguna yang sensitif gerakan. Hari tanpa sesi = celah.
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { trendColors, type TrendDay } from '../lib/dashboard';
import { percentText } from '../lib/reports';
import { useTheme } from '../theme/ThemeProvider';
import { darkTokens, lightTokens } from '../theme/tokens';

export default function TrendChart({ days }: { days: TrendDay[] }) {
  const { theme } = useTheme();
  const colors = trendColors(theme);
  const tokens = theme === 'dark' ? darkTokens : lightTokens;
  const data = days.map((d) => ({
    label: `${d.date.slice(8, 10)}/${d.date.slice(5, 7)}`,
    guru: d.teachers_percent,
    karyawan: d.employees_percent,
    siswa: d.students_percent,
  }));
  const hasEmployees = days.some((d) => d.employees_percent !== null);
  const tick = { fill: colors.text, fontSize: 16 };
  return (
    <div className="h-72 w-full" aria-hidden="true" data-testid="grafik-tren">
      <ResponsiveContainer width="100%" height="100%">
        {/* F-19 (WCAG 4.1.2): grafik disembunyikan dari pembaca layar (angka ada di teks), jadi tidak boleh bisa difokus. */}
        <LineChart accessibilityLayer={false} data={data} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
          <CartesianGrid stroke={colors.grid} strokeDasharray="4 4" />
          <XAxis dataKey="label" tick={tick} stroke={colors.text} />
          <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} unit="%" tick={tick} stroke={colors.text} width={56} />
          <Tooltip
            formatter={(value) => percentText(typeof value === 'number' ? value : null)}
            contentStyle={{ fontSize: 16, backgroundColor: tokens.surface, color: tokens.text, borderColor: tokens['primary-soft'] }}
            labelStyle={{ color: tokens.text }}
          />
          <Legend wrapperStyle={{ fontSize: 16 }} />
          <Line type="linear" dataKey="guru" name="Guru" stroke={colors.teachers} strokeWidth={3} dot={{ r: 4 }} isAnimationActive={false} />
          {hasEmployees && (
            <Line
              type="linear"
              dataKey="karyawan"
              name="Karyawan"
              stroke={colors.employees}
              strokeWidth={3}
              strokeDasharray="2 5"
              strokeLinecap="round"
              dot={{ r: 4, strokeDasharray: '0' }}
              isAnimationActive={false}
            />
          )}
          <Line
            type="linear"
            dataKey="siswa"
            name="Siswa"
            stroke={colors.students}
            strokeWidth={3}
            strokeDasharray="8 5"
            dot={{ r: 4, strokeDasharray: '0' }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
