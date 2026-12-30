import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

const script = readFileSync(new URL('../www/appearance.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../www/styles.css', import.meta.url), 'utf8');

function tokens(selector) {
  const declarations = css.split(`${selector} {`)[1].split('}')[0];
  return Object.fromEntries([...declarations.matchAll(/--([a-z-]+): (#[\da-f]{6});/g)]
    .map(([, name, value]) => [name, value]));
}

const palettes = { dark: tokens(':root'), light: tokens(':root[data-theme="light"]') };

function boot(stored, dark) {
  let listener;
  const chrome = [];
  const meta = {};
  const dataset = {};
  const media = { matches: dark, addEventListener: (_, callback) => { listener = callback; } };
  const localStorage = { getItem: () => stored, setItem: (_, value) => { stored = value; } };
  const window = {
    matchMedia: () => media,
    getComputedStyle: root => ({ getPropertyValue: name => palettes[root.dataset.theme][name.slice(2)] }),
    Capacitor: {
      isPluginAvailable: name => name === 'BitChrome',
      Plugins: { BitChrome: { setTheme: async value => { chrome.push({ ...value }); } } },
    },
  };
  runInNewContext(script, { window, localStorage, document: { documentElement: { dataset }, querySelector: () => meta } });
  return {
    appearance: window.bitAppearance, chrome, meta, dataset,
    stored: () => stored,
    changeSystem: value => { media.matches = value; listener(); },
  };
}

test('system mode follows changes and updates the app chrome', () => {
  const app = boot(null, false);
  assert.equal(app.appearance.preference, 'system');
  assert.equal(app.dataset.theme, 'light');
  app.changeSystem(true);
  assert.equal(app.dataset.theme, 'dark');
  assert.equal(app.meta.content, '#0b1216');
  assert.deepEqual(app.chrome, [
    { light: true, background: '#f6eee1' },
    { light: false, background: '#0b1216' },
  ]);
});

function luminance(hex) {
  const channels = hex.slice(1).match(/../g).map(channel => parseInt(channel, 16) / 255);
  const srgb = channels.map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2];
}

for (const [theme, palette] of Object.entries(palettes)) {
  test(`${theme} text and input controls meet minimum contrast`, () => {
    const pairs = [
      ['text', 'surface', 4.5], ['muted', 'surface', 4.5], ['muted', 'raised', 4.5],
      ['accent', 'tint', 4.5], ['on-accent', 'accent', 4.5], ['danger', 'danger-tint', 4.5],
      ['control-line', 'field', 3],
    ];
    for (const [foreground, background, minimum] of pairs) {
      const [low, high] = [luminance(palette[foreground]), luminance(palette[background])].sort((a, b) => a - b);
      const contrast = (high + 0.05) / (low + 0.05);
      assert.ok(contrast >= minimum, `${foreground} on ${background} gives ${contrast.toFixed(2)}:1`);
    }
  });
}

test('explicit mode persists and switching back picks up the current system mode', () => {
  const app = boot('dark', false);
  assert.equal(app.dataset.theme, 'dark');
  app.appearance.setPreference('light');
  app.changeSystem(true);
  assert.equal(app.dataset.theme, 'light');
  assert.equal(app.stored(), 'light');
  assert.equal(boot(app.stored(), true).dataset.theme, 'light');
  app.appearance.setPreference('system');
  assert.equal(app.dataset.theme, 'dark');
  assert.equal(app.stored(), 'system');
});
