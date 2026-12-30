import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

const window = {};
runInNewContext(readFileSync(new URL('../www/assistant-core.js', import.meta.url), 'utf8'), {window, TextDecoder});
const assistant = window.bitAssistant;

test('supported speech languages retain their codes and Marwari uses detection', () => {
  for (const code of ['mr-IN', 'bn-IN', 'gu-IN', 'te-IN']) assert.equal(assistant.speechLanguage(code), code);
  assert.equal(assistant.speechLanguage('mwr-IN'), 'auto');
  assert.equal(assistant.languageOf('कितो खरच भयो', 'mwr-IN', 'en-IN'), 'mwr-IN');
});

test('filtration preserves merchant names, negations and money tokens', () => {
  assert.equal(assistant.cleanTranscript('Um, do not record ₹200 at The Store'), 'do not record ₹200 at The Store');
  assert.equal(assistant.cleanTranscript('The shop is A Mart'), 'The shop is A Mart');
  assert.equal(assistant.digits('२४० / ২৪০ / ૨૪૦ / ౨౪౦'), '240 / 240 / 240 / 240');
});

test('expense drafts require an affirmative statement and a single amount', () => {
  assert.deepEqual({ ...assistant.expenseFields('स्विगी वर २४० रुपये खर्च केले') }, { merchant: 'स्विगी', amount: '240' });
  assert.deepEqual({ ...assistant.expenseFields('સ્વિગી પર ૨૪૦ રૂપિયા ખર્ચ કર્યા') }, { merchant: 'સ્વિગી', amount: '240' });
  assert.equal(assistant.expenseFields('स्विगी वर २४० रुपये खर्च केले?'), null);
  assert.equal(assistant.expenseFields('स्विगी वर २४० आणि ३०० रुपये खर्च केले'), null);
  assert.deepEqual({ ...assistant.expenseFields('Log ₹240 at Swiggy') }, { merchant: 'Swiggy', amount: '240' });
  assert.equal(assistant.expenseFields('Did I spend ₹240 at Swiggy?'), null);
});

test('navigation opens explicit commands and budget replies use the supplied figures', () => {
  assert.equal(assistant.routeFor('বিল দেখাও'), 'bills');
  assert.equal(assistant.routeFor('Could you explain how to open bills?'), undefined);
  assert.equal(assistant.spendingCategory('How much did I spend on food this month?'), 'Food');
  assert.equal(assistant.spendingCategory('How much did I spend on Swiggy?'), null);
  const text = assistant.ledgerReply({ limit: 100, spent: 125, left: -25 }, 'mr-IN', paise => `₹${paise / 100}`);
  assert.match(text, /बजेटपेक्षा जास्त खर्च: ₹0\.25/);
});

test('streaming reveals answer tokens despite split frames and ignores reasoning', async () => {
  const encoder = new TextEncoder();
  const pieces = [
    'data: {"choices":[{"delta":{"reasoning_content":"ignore"}}]}\r\n\r\n',
    'data: {"choices":[{"delta":{"content":"নম',
    'স্কার"}}]}\n\ndata: {"choices":[{"delta":{"content":"!"}}]}\ndata: [DONE]\n',
  ];
  const body = new ReadableStream({ start(controller) {
    pieces.forEach(piece => controller.enqueue(encoder.encode(piece)));
    controller.close();
  } });
  const shown = [];
  const response = new Response(body, {headers: {'content-type':'text/event-stream'}});
  assert.equal(await assistant.readChatStream(response, partial => shown.push(partial)), 'নমস্কার!');
  assert.deepEqual(shown, ['নমস্কার', 'নমস্কার!']);
});
