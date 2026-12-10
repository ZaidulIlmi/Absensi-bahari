// F-13: saveFile membuat tautan sementara ber-atribut download lalu mengekliknya.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { saveFile } from './download';

afterEach(() => vi.restoreAllMocks());

describe('saveFile', () => {
  it('mengeklik tautan download dengan nama berkas lalu membuangnya dari halaman', () => {
    const clicked: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this);
    });
    saveFile('blob:kartu', 'kartu-qr-4A.pdf');
    expect(clicked).toHaveLength(1);
    expect(clicked[0].getAttribute('href')).toBe('blob:kartu');
    expect(clicked[0].download).toBe('kartu-qr-4A.pdf');
    expect(document.querySelector('a[download]')).toBeNull();
  });
});
