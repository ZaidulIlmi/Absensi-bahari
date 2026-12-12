// SDBM-UI-05: tabel responsif berhalaman, maksimal 25 baris per halaman.
import { useId, useState, type ReactNode } from 'react';
import { Button } from './Button';

export const MAX_PAGE_SIZE = 25;

export interface Column<T> {
  key: string;
  header: string;
  /** Isi sel kustom; bila kosong, nilai `row[key]` ditampilkan apa adanya. */
  render?: (row: T) => ReactNode;
}

/** F-04: data diambil per halaman dari server; `rows` = isi halaman `page`. */
export interface ServerPagination {
  page: number;
  total: number;
  onPageChange: (page: number) => void;
  /** Saat memuat, tombol halaman dinonaktifkan. */
  loading?: boolean;
}

interface DataTableProps<T> {
  caption: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  /** Baris per halaman; nilai di atas 25 dibatasi menjadi 25. */
  pageSize?: number;
  emptyText?: string;
  serverPagination?: ServerPagination;
}

export function DataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  pageSize = MAX_PAGE_SIZE,
  emptyText = 'Belum ada data',
  serverPagination,
}: DataTableProps<T>) {
  const size = Math.min(Math.max(1, pageSize), MAX_PAGE_SIZE);
  const total = serverPagination ? serverPagination.total : rows.length;
  const pageCount = Math.max(1, Math.ceil(total / size));
  const [localPage, setLocalPage] = useState(1);
  // Bila data berkurang (mis. setelah hapus/filter), tetap di halaman terakhir yang sah.
  const current = Math.min(serverPagination ? serverPagination.page : localPage, pageCount);
  const start = (current - 1) * size;
  const visible = serverPagination ? rows.slice(0, size) : rows.slice(start, start + size);
  const busy = serverPagination?.loading ?? false;
  const setPage = (next: number) => (serverPagination ? serverPagination.onPageChange(next) : setLocalPage(next));
  const captionId = useId();

  return (
    <div className="flex flex-col gap-3">
      {/* F-19 (WCAG 2.1.1): di HP tabel bisa digeser ke samping; wadahnya bisa difokus agar bisa digeser dengan papan ketik. */}
      <div role="region" aria-labelledby={captionId} tabIndex={0} className="overflow-x-auto rounded-xl border border-line bg-background">
        <table className="tabular w-full border-collapse text-left text-base">
          <caption id={captionId} className="px-4 py-3 text-left text-lg font-bold">
            {caption}
          </caption>
          <thead className="border-t border-line bg-surface">
            <tr>
              {columns.map((column) => (
                <th key={column.key} scope="col" className="whitespace-nowrap px-4 py-3 font-bold text-text-muted">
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
                <tr key={rowKey(row)} className="border-t border-line hover:bg-primary-soft">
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

      {total > 0 && visible.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-text-muted">
            Menampilkan {start + 1}–{start + visible.length} dari {total}
          </p>
          {pageCount > 1 && (
            <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:flex-nowrap">
              <Button variant="secondary" disabled={busy || current === 1} onClick={() => setPage(current - 1)}>
                Sebelumnya
              </Button>
              <span
                aria-live="polite"
                className="order-first w-full whitespace-nowrap text-center sm:order-none sm:w-auto sm:px-2"
              >
                Halaman {current} dari {pageCount}
              </span>
              <Button variant="secondary" disabled={busy || current === pageCount} onClick={() => setPage(current + 1)}>
                Berikutnya
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
