// Judul layar S04 Pindai Kartu Siswa (F-12) dengan penanda kode layar.
export function ScanHeader({ title }: { title: string }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <h1 className="text-2xl font-bold">{title}</h1>
      <span className="rounded-full bg-accent-soft px-3 py-1 font-semibold text-accent">S04</span>
    </div>
  );
}
