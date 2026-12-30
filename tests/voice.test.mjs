import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

test('the worklet emits 100 ms mono PCM frames and flushes trailing audio', () => {
  const frames = [];
  let Worklet;
  class Processor {
    constructor() { this.port = { postMessage(value) { frames.push(value); } }; }
  }
  runInNewContext(readFileSync(new URL('../www/voice-pcm.js', import.meta.url), 'utf8'), {
    AudioWorkletProcessor: Processor, sampleRate: 48000, registerProcessor(_, value) { Worklet = value; },
  });
  const worklet = new Worklet();
  worklet.process([[new Float32Array(4800).fill(0.5)]]);
  worklet.process([[new Float32Array(480).fill(-0.5)]]);
  worklet.port.onmessage();
  assert.equal(frames[0].byteLength, 3200);
  assert.equal(new DataView(frames[0]).getInt16(0, true), 16383);
  assert.equal(frames[1].byteLength, 320);
  assert.equal(new DataView(frames[1]).getInt16(0, true), -16384);
  assert.equal(frames[2], 'flushed');
});

test('realtime speech starts sending before stop and waits for the final result', async () => {
  const window = {};
  const sent = [];
  class Socket extends EventTarget {
    static OPEN = 1;
    readyState = 1;
    constructor(url, protocol) {
      super();
      assert.equal(new URL(url).searchParams.get('language_code'), 'mr-IN');
      assert.equal(new URL(url).searchParams.get('stream_type'), 'fast');
      assert.equal(new URL(url).searchParams.has('key'), false);
      assert.equal(protocol, 'api-subscription-key.test-value');
    }
    send(data) {
      sent.push(data);
      if (typeof data === 'string' && JSON.parse(data).event === 'end') {
        this.emit({ event: 'transcript.final', utterance_idx: 0, text: 'नमस्कार' });
        this.emit({ event: 'session.end' });
      }
    }
    emit(data) { this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(data) })); }
    close() { this.readyState = 3; this.dispatchEvent(new Event('close')); }
  }
  runInNewContext(readFileSync(new URL('../www/voice-capture.js', import.meta.url), 'utf8'), {
    window, WebSocket: Socket, URL, URLSearchParams, AbortController, clearTimeout, setTimeout,
  });
  const captions = [];
  const capture = new window.BitVoiceCapture({key:'test-value', language:'mr-IN', onPartial: text => captions.push(text)});
  capture.connect();
  capture.frames.push(new ArrayBuffer(3200));
  capture.socket.emit({event:'session.begin'});
  assert.equal(sent.length, 1);
  capture.socket.emit({event:'transcript.partial', text:'नम'});
  assert.deepEqual({ ...await capture.stop() }, { text:'नमस्कार', language:'mr-IN' });
  assert.deepEqual(captions, ['नम', 'नमस्कार']);
});
