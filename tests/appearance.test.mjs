import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

const script = readFileSync(new URL('../www/appearance.js', import.meta.url), 'utf8');

function boot(stored, dark) {
  let listener;
  const colors = [];
  const meta = {};
  const dataset = {};
  const media = { matches: dark, addEventListener: (_, callback) => { listener = callback; } };
  const localStorage = { getItem: () => stored, setItem: (_, value) => { stored = value; } };
  const window = {
    matchMedia: () => media,
    Capacitor: {
      isPluginAvailable: name => name === 'BitChrome',
      Plugins: { BitChrome: { setTheme: async ({light}) => { colors.push(light); } } },
    },
  };
  runInNewContext(script, { window, localStorage, document: { documentElement: { dataset }, querySelector: () => meta } });
  return {
    appearance: window.bitAppearance, colors, meta, dataset,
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
  assert.deepEqual(app.colors, [true, false]);
});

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
