// Pasang tema pilihan pengguna sebelum React dimuat agar layar tidak berkedip.
// Kunci harus sama dengan THEME_STORAGE_KEY di src/theme/ThemeProvider.tsx.
// File terpisah (bukan skrip inline) supaya tetap lolos CSP di F-17.
(function () {
  try {
    var theme = window.localStorage.getItem('sb9-theme');
    if (theme === 'light' || theme === 'dark') {
      document.documentElement.setAttribute('data-theme', theme);
    }
  } catch (e) {
    // localStorage diblokir (mode privat): ikuti pengaturan perangkat lewat CSS.
  }
})();
