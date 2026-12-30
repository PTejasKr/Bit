import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const context = vm.createContext({ window: {}, TextEncoder });
for (const script of ['wallet.js', 'assistant-core.js', 'ledger.js']) {
  vm.runInContext(readFileSync(new URL('../www/' + script, import.meta.url), 'utf8'), context);
}
const { bitWallet, bitLedger } = context.window;
const rows = [
  { id: '1', merchant: 'Uber', category: 'Travel', amountPaise: 3050, date: '2026-12-02' },
  { id: '2', merchant: 'Uber', category: 'Travel', amountPaise: 18650, date: '2026-12-28' },
  { id: '3', merchant: 'Metro', category: 'Travel', amountPaise: 6500, date: '2026-12-28' },
  { id: '4', merchant: 'Uber', category: 'Travel', amountPaise: 7000, date: '2026-11-29' },
  { id: '5', merchant: 'Uber Eats', category: 'Food', amountPaise: 10900, date: '2026-12-29' },
];
const backupData = { monthlyBudgetPaise: 250000, entries: rows };
const ask = (text, language) => bitLedger.query(text, rows, '2026-12-29', language);

test('ledger sums actual paise by merchant, category, and period', () => {
  assert.equal(ask('How much did I spend on Uber?').amountPaise, 21700);
  assert.equal(ask('How much have I spent on Uber yesterday?').amountPaise, 18650);
  assert.equal(ask('How much did I spend on transport last month?').amountPaise, 7000);
  assert.equal(ask('How much did I spend on travel this week?').amountPaise, 25150);
  assert.equal(ask('How much did I spend on Uber last week?').amountPaise, 0);
  assert.equal(ask('How much did I pay on 2026-12-02?').amountPaise, 3050);
  assert.equal(ask('How much did I spend on Uber all time?').amountPaise, 28700);
  assert.equal(ask('List expenses yesterday').rows.length, 2);
});

test('ledger distinguishes unsupported dates and no matching transactions', () => {
  assert.equal(ask('How much did I spend on Uber on Friday?').unsupported, 'time');
  assert.equal(ask('How much did I spend on 2026-02-30?').unsupported, 'time');
  assert.equal(ask('How much did I spend on Uber in the past 3 days?').unsupported, 'time');
  assert.equal(ask('How much did I spend on Lyft?').rows.length, 0);
  assert.equal(ask('How much should I budget?'), null);
});

test('mixed-language ledger questions match stored merchant names', () => {
  assert.equal(ask('Uber वर काल किती खर्च केला?', 'mr-IN').amountPaise, 18650);
  assert.equal(ask('Uber-এ গত মাসে কত খরচ করেছি?', 'bn-IN').amountPaise, 7000);
  assert.equal(ask('Uber પર ગઈકાલે કેટલો ખર્ચ થયો?', 'gu-IN').amountPaise, 18650);
  assert.equal(ask('Uber కోసం నిన్న ఎంత ఖర్చు చేశాను?', 'te-IN').amountPaise, 18650);
});

test('backups round-trip transactions and budget without credentials, chat, or demo entries', () => {
  const old = { ...rows[0], id: 'seed-2' };
  const file = bitWallet.backup({ ...backupData, entries: [old, ...rows], apiKey: 'example-do-not-export', messages: ['private conversation'] });
  assert.equal(file.includes('example-do-not-export'), false);
  assert.equal(file.includes('private conversation'), false);
  assert.equal(file.includes('seed-2'), false);
  assert.deepEqual(JSON.parse(JSON.stringify(bitWallet.restore(file))), backupData);
});

test('restore rejects malformed, unsupported, oversized and duplicate data', () => {
  assert.throws(() => bitWallet.restore('{"version":1}'));
  assert.throws(() => bitWallet.restore(' '.repeat(bitWallet.maxFileSize + 1)));
  for (const change of [{ date: '2026-02-30' }, { amountPaise: 2.5 }, { category: 'Unknown' }]) {
    assert.throws(() => bitWallet.backup({ ...backupData, entries: [{ ...rows[0], ...change }] }));
  }
  assert.throws(() => bitWallet.backup({ ...backupData, entries: [rows[0], rows[0]] }));
});
