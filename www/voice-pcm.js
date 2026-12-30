class BitPcmProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.phase = 0;
    this.sum = 0;
    this.samples = 0;
    this.resetFrame();
    this.port.onmessage = () => {
      this.flush();
      this.port.postMessage('flushed');
    };
  }

  resetFrame() {
    this.frame = new DataView(new ArrayBuffer(3200));
    this.offset = 0;
  }

  flush() {
    if (!this.offset) return;
    const bytes = this.frame.buffer.slice(0, this.offset);
    this.port.postMessage(bytes, [bytes]);
    this.resetFrame();
  }

  process(inputs) {
    for (const sample of inputs[0]?.[0] || []) {
      this.sum += sample;
      this.samples++;
      this.phase += 16000;
      if (this.phase >= sampleRate) {
        const pcm = Math.max(-1, Math.min(1, this.sum / this.samples));
        this.frame.setInt16(this.offset, pcm * (pcm < 0 ? 32768 : 32767), true);
        this.offset += 2;
        this.phase -= sampleRate;
        this.sum = 0;
        this.samples = 0;
        if (this.offset === this.frame.byteLength) this.flush();
      }
    }
    return true;
  }
}

registerProcessor('bit-pcm', BitPcmProcessor);
