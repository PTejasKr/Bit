(() => {
  'use strict';

  const storageKey = 'bit.appearance';
  const options = ['system', 'light', 'dark'];
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
  let preference = 'system';

  try {
    const saved = localStorage.getItem(storageKey);
    if (options.includes(saved)) preference = saved;
  } catch {
    // Still follow the device theme when storage is unavailable.
  }

  function applyTheme() {
    const theme = preference === 'system' ? (systemDark.matches ? 'dark' : 'light') : preference;
    const root = document.documentElement;
    root.dataset.theme = theme;
    const background = window.getComputedStyle(root).getPropertyValue('--canvas').trim();
    if (!background) return;
    document.querySelector('meta[name="theme-color"]').content = background;

    const capacitor = window.Capacitor;
    if (capacitor?.isPluginAvailable?.('BitChrome')) {
      capacitor.Plugins.BitChrome.setTheme({ light: theme === 'light', background }).catch(() => {});
    }
  }

  window.bitAppearance = {
    get preference() { return preference; },
    setPreference(value) {
      if (!options.includes(value)) return;
      preference = value;
      try { localStorage.setItem(storageKey, value); } catch {
        // The choice still applies for this session.
      }
      applyTheme();
    },
  };

  applyTheme();
  const followSystem = () => {
    if (preference === 'system') applyTheme();
  };
  if (systemDark.addEventListener) systemDark.addEventListener('change', followSystem);
  else systemDark.addListener(followSystem);
})();
