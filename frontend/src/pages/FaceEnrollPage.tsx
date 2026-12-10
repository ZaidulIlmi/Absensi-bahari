// Rekam Wajah guru (F-09; SB9-F-09, SB9-F-02, SDBM-UI-04). Status dari API-02 (/auth/me),
// rekam lewat API-25, hapus lewat API-26. Wajah wajib direkam sebelum absen masuk (F-10).
import { useState } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { Button } from '../components/Button';
import { DeleteDialog } from '../components/DeleteDialog';
import { FaceCapture } from '../components/FaceCapture';
import { StatusMessage } from '../components/StatusMessage';
import { formatDateTime } from '../lib/format';
import { useApiResource } from '../lib/useApiResource';

interface Me {
  face_enrolled: boolean | null;
  face_enrolled_at: string | null;
}

// Zona waktu sekolah untuk guru baru tersedia di API-23 (F-10); sementara WIB (bawaan sekolah).
const SCHOOL_TIMEZONE = 'Asia/Jakarta';

export function FaceEnrollPage() {
  const { request } = useAuth();
  const [reload, setReload] = useState(0);
  const me = useApiResource<Me>('/auth/me', reload, 'Gagal: Status wajah tidak bisa dimuat');
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function enroll(photos: string[]): Promise<string> {
    setNotice(null);
    const saved = await request<{ message: string }>('/teacher/face/enroll', { method: 'POST', body: { photos } });
    setReload((n) => n + 1);
    return saved.message;
  }

  const enrolled = me.data?.face_enrolled === true;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold">Rekam Wajah</h1>
        <p className="text-text-muted">
          Wajah dipakai untuk absen masuk. Yang disimpan hanya kode wajah terenkripsi, bukan foto.
        </p>
      </header>

      {me.error && <StatusMessage variant="danger">{me.error}</StatusMessage>}
      {me.data &&
        (enrolled ? (
          <p className="font-semibold text-success">
            Wajah sudah direkam
            {me.data.face_enrolled_at ? ` pada ${formatDateTime(me.data.face_enrolled_at, SCHOOL_TIMEZONE)}` : ''}. Rekam
            ulang bila wajah sering tidak dikenali.
          </p>
        ) : (
          <StatusMessage variant="warning">Wajah Anda belum direkam. Rekam wajah sebelum absen masuk.</StatusMessage>
        ))}
      {notice && <StatusMessage variant="success">{notice}</StatusMessage>}

      <FaceCapture onSubmit={enroll} />

      {enrolled && !deleting && (
        <div>
          <Button variant="danger" onClick={() => setDeleting(true)}>
            Hapus data wajah saya
          </Button>
        </div>
      )}
      {deleting && (
        <DeleteDialog
          title="Hapus data wajah Anda?"
          description="Setelah dihapus, Anda tidak bisa absen masuk sampai merekam wajah lagi."
          onConfirm={async () => (await request<{ message: string }>('/teacher/face', { method: 'DELETE' })).message}
          onDone={(message) => {
            setDeleting(false);
            setNotice(message);
            setReload((n) => n + 1);
          }}
          onCancel={() => setDeleting(false)}
        />
      )}
    </div>
  );
}
