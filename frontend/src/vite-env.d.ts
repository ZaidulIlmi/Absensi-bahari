/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Alamat API (bawaan /api: lewat Nginx/proxy di domain yang sama). */
  readonly VITE_API_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
