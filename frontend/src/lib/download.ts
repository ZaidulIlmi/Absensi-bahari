// F-13: simpan berkas (blob URL) ke perangkat lewat tautan sementara ber-atribut `download`.
// Dipisah agar tes bisa menggantinya (jsdom tidak bisa mengunduh).

/** Mulai unduhan `url` (blob:) dengan nama `filename`. */
export function saveFile(url: string, filename: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
}
