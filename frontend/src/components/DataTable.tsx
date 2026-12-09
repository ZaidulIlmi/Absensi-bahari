// SDBM-UI-05: tabel responsif berhalaman, maksimal 25 baris per halaman.
import { useState, type ReactNode } from 'react';
import { Button } from './Button';

export const MAX_PAGE_SIZE = 25;

export interface Column<T> {
  key: string;
  header: string;
  /** Isi sel kustom; bila kosong, nilai `row[key]` ditampilkan apa adanya. */
  render?: (row: T) => ReactNode;
}

interface DataTableProps<T> {
  caption: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  /** Baris per halaman; nilai di atas 25 dibatasi menjadi 25. */
  pageSize?: number;
  emptyText?: string;
}

export function DataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  pageSize = MAX_PAGE_SIZE,
  emptyText = 'Belum ada data',
}: DataTableProps<T>) {
  const size = Math.min(Math.max(1, pageSize), MAX_PAGE_SIZE);
  const pageCount = Math.max(1, Math.ceil(rows.length / size));
  const [page, setPage] = useState(1);
  // Bila data berkurang (mis. setelah hapus/filter), tetap di halaman terakhir yang sah.
  const current = Math.min(page, pageCount);
  const start = (current - 1) * size;
  const visible = rows.slice(start, start + size);

  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto rounded-lg border-2 border-primary-soft">
        <table className="w-full border-collapse text-left text-base">
          <caption className="p-3 text-left font-semibold">{caption}</caption>
          <thead className="bg-primary-soft">
            <tr>
              {columns.map((column) => (
                <th key={column.key} scope="col" className="whitespace-nowrap px-4 py-3 font-semibold">
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-6 text-center text-text-muted">
                  {emptyText}
                </td>
              </tr>
            ) : (
              visible.map((row) => (
                <tr key={rowKey(row)} className="border-t border-primary-soft even:bg-surface">
                  {columns.map((column) => (
                    <td key={column.key} className="px-4 py-3">
                      {column.render ? column.render(row) : String((row as Record<string, unknown>)[column.key] ?? '')}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {rows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-text-muted">
            Menampilkan {start + 1}–{start + visible.length} dari {rows.length}
          </p>
          {pageCount > 1 && (
            <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:flex-nowrap">
              <Button variant="secondary" disabled={current === 1} onClick={() => setPage(current - 1)}>
                Sebelumnya
              </Button>
              <span
                aria-live="polite"
                className="order-first w-full whitespace-nowrap text-center sm:order-none sm:w-auto sm:px-2"
              >
                Halaman {current} dari {pageCount}
              </span>
              <Button variant="secondary" disabled={current === pageCount} onClick={() => setPage(current + 1)}>
                Berikutnya
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
