// Halaman sementara untuk menu yang layarnya belum dibangun.
import type { NavItem } from '../layout/navigation';

export function PlaceholderPage({ item }: { item: NavItem }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{item.label}</h1>
        {item.screen && (
          <span className="rounded-full bg-accent-soft px-3 py-1 font-semibold text-accent">{item.screen}</span>
        )}
      </div>
      <p className="text-text-muted">Layar ini dibangun di {item.feature}.</p>
    </section>
  );
}

export function NotFoundPage() {
  return (
    <section className="flex flex-col gap-3">
      <h1 className="text-2xl font-bold">Halaman tidak ditemukan</h1>
      <p className="text-text-muted">Periksa alamat atau pilih menu di samping.</p>
    </section>
  );
}
