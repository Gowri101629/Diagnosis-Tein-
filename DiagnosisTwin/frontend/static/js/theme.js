/**
 * DiagnosTwin AI - Theme Controller (Light & Dark Theme Switcher)
 * Warm Cream (#F3EAE1) & Sand (#E4CEBC) Minimalist Editorial Palette
 */
(function() {
  const THEME_KEY = 'diagnostwin_theme';

  function getPreferredTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved) return saved;
    return 'light'; // default to Light editorial theme
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);

    // Update all toggle buttons in DOM
    document.querySelectorAll('.theme-toggle-btn').forEach(btn => {
      const icon = btn.querySelector('.theme-icon') || btn;
      const text = btn.querySelector('.theme-text');
      if (theme === 'light') {
        if (text) text.textContent = 'Light Mode';
        if (icon) icon.innerHTML = '☀️';
        btn.setAttribute('title', 'Switch to Dark Theme');
      } else {
        if (text) text.textContent = 'Dark Mode';
        if (icon) icon.innerHTML = '🌙';
        btn.setAttribute('title', 'Switch to Light Theme');
      }
    });

    window.dispatchEvent(new CustomEvent('themeChanged', { detail: { theme } }));
  }

  // Apply immediately before DOM renders to prevent flicker
  applyTheme(getPreferredTheme());

  document.addEventListener('DOMContentLoaded', () => {
    applyTheme(getPreferredTheme());

    document.querySelectorAll('.theme-toggle-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const current = document.documentElement.getAttribute('data-theme') || 'dark';
        const next = current === 'dark' ? 'light' : 'dark';
        applyTheme(next);
      });
    });
  });

  window.DiagnosTwinTheme = {
    get: getPreferredTheme,
    set: applyTheme,
    toggle: () => {
      const current = document.documentElement.getAttribute('data-theme') || 'dark';
      applyTheme(current === 'dark' ? 'light' : 'dark');
    }
  };
})();
