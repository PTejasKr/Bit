(() => {
  const keyterms = ['UPI', 'rupees', 'paise', 'Swiggy', 'Zomato', 'Airtel', 'Jio', 'Rapido'];
  const maxMs = 25000;

  function wav(frames) {
    const bytes = frames.reduce((total, frame) => total + frame.byteLength, 0);
    if (!bytes) return null;
    const header = new DataView(new ArrayBuffer(44));
    for (const [offset, value] of [[0, 'RIFF'], [8, 'WAVE'], [12, 'fmt '], [36, 'data']]) {
      Array.from(value).forEach((char, index) => header.setUint8(offset + index, char.charCodeAt(0)));
    }
    header.setUint32(4, 36 + bytes, true);
    header.setUint32(16, 16, true);
    header.setUint16(20, 1, true);
    header.setUint16(22, 1, true);
    header.setUint32(24, 16000, true);
    header.setUint32(28, 32000, true);
    header.setUint16(32, 2, true);
    header.setUint16(34, 16, true);
    header.setUint32(40, bytes, true);
    return new Blob([header.buffer, ...frames], { type: 'audio/wav' });
  }

  class Capture {
    constructor({ key, language, onPartial, onLimit }) {
      Object.assign(this, { key, language, onPartial, onLimit });
      this.frames = [];
      this.finals = new Map();
      this.sent = 0;
      this.aborter = new AbortController();
    }

    async start() {
      try {
        try {
          this.context = new AudioContext();
          this.resuming = this.context.resume().catch(() => {});
        } catch { /* Use MediaRecorder if Web Audio is unavailable. */ }
        this.stream = await navigator.mediaDevices.getUserMedia({ audio: {
          channelCount: 1, echoCancellation: true, noiseSuppression: true,
        } });
        if (this.aborter.signal.aborted) { this.releaseMic(); return; }
        try {
          if (!this.context?.audioWorklet) throw new Error('AudioWorklet unavailable');
          await this.resuming;
          await this.context.audioWorklet.addModule('./voice-pcm.js');
          if (this.aborter.signal.aborted) return;
          this.node = new AudioWorkletNode(this.context, 'bit-pcm');
          const mute = this.context.createGain();
          mute.gain.value = 0;
          this.node.connect(mute).connect(this.context.destination);
          this.context.createMediaStreamSource(this.stream).connect(this.node);
          this.node.port.onmessage = ({ data }) => {
            if (data === 'flushed') { this.flushed?.(); return; }
            if (this.aborter.signal.aborted) return;
            this.frames.push(data);
            this.sendFrames();
          };
          this.connect();
        } catch {
          this.context?.close().catch(() => {});
          if (this.aborter.signal.aborted) return;
          this.recordCompressed();
        }
        this.timer = setTimeout(this.onLimit, maxMs);
      } catch (error) {
        this.cancel();
        throw error;
      }
    }

    connect() {
      const url = new URL('wss://api.sarvam.ai/speech-to-text-realtime/ws');
      url.search = new URLSearchParams({
        language_code: this.language, model: 'saaras:v4', stream_type: 'fast', mode: 'transcribe',
        encoding: 'linear16', sample_rate: '16000', endpointing: 'vad', silence_duration_ms: '650',
        min_speech_duration_ms: '160', keyterms: JSON.stringify(keyterms),
      });
      try { this.socket = new WebSocket(url, `api-subscription-key.${this.key}`); }
      catch { return; }
      this.ended = new Promise(resolve => {
        this.socket.addEventListener('message', ({ data }) => {
          let result;
          try { result = JSON.parse(data); } catch { return; }
          if (result.event === 'session.begin') { this.ready = true; this.sendFrames(); }
          if (result.event === 'transcript.final' && result.text) {
            this.finals.set(result.utterance_idx ?? this.finals.size, result.text);
            if (result.language) this.detectedLanguage = result.language;
          }
          if (result.event === 'transcript.partial' || result.event === 'transcript.final') {
            this.onPartial([...this.finals.values(), result.event === 'transcript.partial' ? result.text : ''].filter(Boolean).join(' '));
          }
          if (result.event === 'session.end') resolve(true);
          if (result.event === 'error' && result.is_fatal) resolve(false);
        });
        this.socket.addEventListener('error', () => resolve(false), { once: true });
        this.socket.addEventListener('close', () => resolve(false), { once: true });
      });
    }

    sendFrames() {
      if (!this.ready || this.socket?.readyState !== WebSocket.OPEN) return;
      while (this.sent < this.frames.length) this.socket.send(this.frames[this.sent++]);
    }

    recordCompressed() {
      const supported = ['audio/webm;codecs=opus', 'audio/mp4'].find(type => MediaRecorder.isTypeSupported(type));
      this.recorder = supported ? new MediaRecorder(this.stream, { mimeType: supported }) : new MediaRecorder(this.stream);
      const blobs = [];
      this.compressed = new Promise(resolve => {
        this.recorder.ondataavailable = event => { if (event.data.size) blobs.push(event.data); };
        this.recorder.onstop = () => resolve(blobs.length ? new Blob(blobs, { type: this.recorder.mimeType }) : null);
      });
      this.recorder.start(100);
    }

    releaseMic() {
      clearTimeout(this.timer);
      this.stream?.getTracks().forEach(track => track.stop());
      if (this.context?.state !== 'closed') this.context?.close().catch(() => {});
    }

    async stop() {
      let clip;
      if (this.recorder) {
        if (this.recorder.state !== 'inactive') this.recorder.stop();
        clip = await this.compressed;
      } else if (this.node) {
        await new Promise(resolve => {
          const timer = setTimeout(resolve, 140);
          this.flushed = () => { clearTimeout(timer); resolve(); };
          this.node.port.postMessage('flush');
        });
      }
      this.releaseMic();
      try {
        if (this.ready && this.socket?.readyState === WebSocket.OPEN) {
          this.sendFrames();
          this.socket.send(JSON.stringify({ event: 'end' }));
          const complete = await new Promise(resolve => {
            const timer = setTimeout(() => resolve(false), 2800);
            this.ended.then(value => { clearTimeout(timer); resolve(value); });
          });
          if (complete && this.finals.size) {
            return { text: [...this.finals.values()].join(' '), language: this.detectedLanguage || this.language };
          }
        }
        this.socket?.close();
        if (this.aborter.signal.aborted) return { text: '' };
        return await this.transcribeClip(clip || wav(this.frames));
      } finally {
        this.socket?.close();
      }
    }

    async transcribeClip(clip) {
      if (!clip) return { text: '' };
      const ext = clip.type.includes('wav') ? 'wav' : clip.type.includes('mp4') ? 'mp4' : 'webm';
      const form = new FormData();
      form.append('file', clip, `voice.${ext}`);
      form.append('model', 'saaras:v4');
      form.append('mode', 'transcribe');
      if (this.language !== 'auto') form.append('language_code', this.language);
      const timer = setTimeout(() => this.aborter.abort(), 12000);
      try {
        const response = await fetch('https://api.sarvam.ai/speech-to-text', {
          method: 'POST', headers: { 'api-subscription-key': this.key }, body: form, signal: this.aborter.signal,
        });
        if (!response.ok) throw new Error(`Speech API HTTP ${response.status}`);
        const { transcript, language_code: language } = await response.json();
        return { text: transcript || '', language };
      } finally { clearTimeout(timer); }
    }

    cancel() {
      this.aborter.abort();
      if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop();
      this.releaseMic();
      this.socket?.close();
    }
  }

  window.BitVoiceCapture = Capture;
})();
