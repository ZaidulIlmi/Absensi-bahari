// F-01 / SDBM-UI-05: tabel berhalaman, maksimal 25 baris per halaman.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DataTable, MAX_PAGE_SIZE, type Column } from './DataTable';

interface Siswa {
  id: number;
  nama: string;
}

const columns: Column<Siswa>[] = [
  { key: 'id', header: 'No' },
  { key: 'nama', header: 'Nama', render: (row) => <strong>{row.nama}</strong> },
];

const makeRows = (n: number): Siswa[] =>
  Array.from({ length: n }, (_, i) => ({ id: i + 1, nama: `Siswa ${i + 1}` }));

const bodyRows = () => within(screen.getAllByRole('rowgroup')[1]).getAllByRole('row');

describe('DataTable', () => {
  it('batas baris per halaman adalah 25', () => {
    expect(MAX_PAGE_SIZE).toBe(25);
  });

  it('60 baris → halaman 1 berisi 25 baris', () => {
    render(<DataTable caption="Daftar siswa" columns={columns} rows={makeRows(60)} rowKey={(r) => r.id} />);
    expect(bodyRows()).toHaveLength(25);
    expect(screen.getByText('Halaman 1 dari 3')).toBeInTheDocument();
    expect(screen.getByText('Menampilkan 1–25 dari 60')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sebelumnya' })).toBeDisabled();
  });

  it('pindah halaman dengan Berikutnya dan Sebelumnya', () => {
    render(<DataTable caption="Daftar siswa" columns={columns} rows={makeRows(60)} rowKey={(r) => r.id} />);
    fireEvent.click(screen.getByRole('button', { name: 'Berikutnya' }));
    expect(bodyRows()[0]).toHaveTextContent('Siswa 26');
    expect(screen.getByText('Halaman 2 dari 3')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Berikutnya' }));
    expect(bodyRows()).toHaveLength(10);
    expect(screen.getByText('Menampilkan 51–60 dari 60')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Berikutnya' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Sebelumnya' }));
    expect(bodyRows()[0]).toHaveTextContent('Siswa 26');
  });

  it('pageSize lebih dari 25 tetap dibatasi 25', () => {
    render(
      <DataTable caption="Daftar siswa" columns={columns} rows={makeRows(60)} rowKey={(r) => r.id} pageSize={50} />,
    );
    expect(bodyRows()).toHaveLength(25);
  });

  it('pageSize lebih kecil boleh dipakai', () => {
    render(
      <DataTable caption="Daftar siswa" columns={columns} rows={makeRows(12)} rowKey={(r) => r.id} pageSize={10} />,
    );
    expect(bodyRows()).toHaveLength(10);
    expect(screen.getByText('Halaman 1 dari 2')).toBeInTheDocument();
  });

  it('satu halaman saja → tombol halaman tidak ditampilkan', () => {
    render(<DataTable caption="Daftar siswa" columns={columns} rows={makeRows(5)} rowKey={(r) => r.id} />);
    expect(bodyRows()).toHaveLength(5);
    expect(screen.queryByRole('button', { name: 'Berikutnya' })).toBeNull();
  });

  it('data kosong → pesan "Belum ada data"', () => {
    render(<DataTable caption="Daftar siswa" columns={columns} rows={[]} rowKey={(r) => r.id} />);
    expect(screen.getByText('Belum ada data')).toBeInTheDocument();
  });

  it('kembali ke halaman yang sah bila jumlah data berkurang', () => {
    const { rerender } = render(
      <DataTable caption="Daftar siswa" columns={columns} rows={makeRows(60)} rowKey={(r) => r.id} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Berikutnya' }));
    fireEvent.click(screen.getByRole('button', { name: 'Berikutnya' }));
    rerender(<DataTable caption="Daftar siswa" columns={columns} rows={makeRows(30)} rowKey={(r) => r.id} />);
    expect(screen.getByText('Halaman 2 dari 2')).toBeInTheDocument();
  });

  it('judul tabel (caption) dan isi kolom kustom ditampilkan', () => {
    render(<DataTable caption="Daftar siswa" columns={columns} rows={makeRows(1)} rowKey={(r) => r.id} />);
    expect(screen.getByRole('table', { name: 'Daftar siswa' })).toBeInTheDocument();
    expect(screen.getByText('Siswa 1').tagName).toBe('STRONG');
  });

  // F-04: data dari server per halaman (mis. log audit puluhan ribu baris).
  describe('halaman dari server', () => {
    it('baris yang diberikan dianggap satu halaman; jumlah dari total', () => {
      render(
        <DataTable
          caption="Log"
          columns={columns}
          rows={makeRows(25)}
          rowKey={(r) => r.id}
          serverPagination={{ page: 1, total: 60, onPageChange: () => {} }}
        />,
      );
      expect(bodyRows()).toHaveLength(25);
      expect(screen.getByText('Menampilkan 1–25 dari 60')).toBeInTheDocument();
      expect(screen.getByText('Halaman 1 dari 3')).toBeInTheDocument();
    });

    it('tombol halaman memanggil onPageChange', () => {
      const pages: number[] = [];
      render(
        <DataTable
          caption="Log"
          columns={columns}
          rows={makeRows(25).map((r) => ({ ...r, id: r.id + 25 }))}
          rowKey={(r) => r.id}
          serverPagination={{ page: 2, total: 60, onPageChange: (n) => pages.push(n) }}
        />,
      );
      expect(screen.getByText('Menampilkan 26–50 dari 60')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Berikutnya' }));
      fireEvent.click(screen.getByRole('button', { name: 'Sebelumnya' }));
      expect(pages).toEqual([3, 1]);
    });

    it('halaman terakhir: Berikutnya nonaktif', () => {
      render(
        <DataTable
          caption="Log"
          columns={columns}
          rows={makeRows(10)}
          rowKey={(r) => r.id}
          serverPagination={{ page: 3, total: 60, onPageChange: () => {} }}
        />,
      );
      expect(screen.getByText('Menampilkan 51–60 dari 60')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Berikutnya' })).toBeDisabled();
    });

    it('sedang memuat: tombol halaman nonaktif', () => {
      render(
        <DataTable
          caption="Log"
          columns={columns}
          rows={makeRows(25)}
          rowKey={(r) => r.id}
          serverPagination={{ page: 2, total: 60, onPageChange: () => {}, loading: true }}
        />,
      );
      expect(screen.getByRole('button', { name: 'Berikutnya' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Sebelumnya' })).toBeDisabled();
    });
  });
});
