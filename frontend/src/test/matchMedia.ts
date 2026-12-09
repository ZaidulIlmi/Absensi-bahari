// Tiruan window.matchMedia untuk jsdom (jsdom tidak punya matchMedia).
type Listener = (event: MediaQueryListEvent) => void;

export interface MatchMediaControl {
  /** Ubah pengaturan perangkat lalu kabari pendengar. */
  setDark(dark: boolean): void;
}

export function mockMatchMedia(prefersDark: boolean): MatchMediaControl {
  let dark = prefersDark;
  const listeners = new Set<Listener>();

  window.matchMedia = (query: string) => {
    const isDarkQuery = query.includes('prefers-color-scheme: dark');
    return {
      get matches() {
        return isDarkQuery ? dark : false;
      },
      media: query,
      onchange: null,
      addEventListener: (_type: string, listener: Listener) => listeners.add(listener),
      removeEventListener: (_type: string, listener: Listener) => listeners.delete(listener),
      addListener: (listener: Listener) => listeners.add(listener),
      removeListener: (listener: Listener) => listeners.delete(listener),
      dispatchEvent: () => true,
    } as unknown as MediaQueryList;
  };

  return {
    setDark(next: boolean) {
      dark = next;
      for (const listener of listeners) {
        listener({ matches: next, media: '(prefers-color-scheme: dark)' } as MediaQueryListEvent);
      }
    },
  };
}
