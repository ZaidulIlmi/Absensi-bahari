// F-16 (SB9-F-10 sementara, SB9-F-05): grafik batang hari datang awal per orang (Recharts) di S08.
// Warna dari token tema aktif (earlyColors): batang biru, peringkat 1–3 pink sebagai penanda; angka
// ditulis di ujung batang agar tidak hanya dibedakan warna. Dimuat terpisah (React.lazy), tanpa
// animasi. Isi yang sama tersedia di tabel, jadi grafik disembunyikan dari pembaca layar.
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { earlyColors, type EarlyItem } from '../lib/earlyArrivals';
import { useTheme } from '../theme/ThemeProvider';

const NAME_MAX = 18;

function shortName(name: string): string {
  return name.length > NAME_MAX ? `${name.slice(0, NAME_MAX - 1)}…` : name;
}

export default function EarlyChart({ items }: { items: EarlyItem[] }) {
  const { theme } = useTheme();
  const colors = earlyColors(theme);
  const data = items.map((item) => ({ name: shortName(item.full_name), early: item.early_days, rank: item.rank }));
  const tick = { fill: colors.text, fontSize: 16 };
  return (
    <div className="w-full" style={{ height: Math.max(160, data.length * 44 + 48) }} aria-hidden="true" data-testid="grafik-paling-awal">
      <ResponsiveContainer width="100%" height="100%">
        {/* F-19 (WCAG 4.1.2): grafik disembunyikan dari pembaca layar (daftar peringkat ada di tabel), tidak bisa difokus. */}
        <BarChart accessibilityLayer={false} data={data} layout="vertical" margin={{ top: 8, right: 40, bottom: 8, left: 8 }}>
          <CartesianGrid stroke={colors.grid} strokeDasharray="4 4" horizontal={false} />
          <XAxis type="number" allowDecimals={false} tick={tick} stroke={colors.text} />
          <YAxis type="category" dataKey="name" width={170} tick={tick} stroke={colors.text} />
          <Tooltip
            formatter={(value) => [`${String(value)} hari`, 'Datang awal']}
            cursor={{ fill: colors.grid }}
            contentStyle={{ fontSize: 16, backgroundColor: colors.surface, color: colors.label, borderColor: colors.grid }}
            labelStyle={{ color: colors.label }}
          />
          <Bar dataKey="early" name="Hari datang awal" radius={[0, 6, 6, 0]} isAnimationActive={false}>
            {data.map((d, index) => (
              <Cell key={index} fill={d.rank !== null && d.rank <= 3 ? colors.top : colors.bar} />
            ))}
            <LabelList dataKey="early" position="right" fill={colors.label} fontSize={16} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
