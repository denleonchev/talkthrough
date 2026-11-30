// TypeScript's DOM types don't include the AudioWorklet globals.
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void;

const CHUNK_SAMPLES = 2048;
const MAX_SAMPLE = 32_767;

class MicrophoneProcessor extends AudioWorkletProcessor {
  private chunk = new Int16Array(CHUNK_SAMPLES);
  private length = 0;

  process([[samples = new Float32Array()]]: Float32Array[][]) {
    for (const sample of samples) {
      this.chunk[this.length++] = Math.max(-1, Math.min(1, sample)) * MAX_SAMPLE;
      if (this.length === CHUNK_SAMPLES) this.sendChunk();
    }
    return true;
  }

  private sendChunk() {
    this.port.postMessage(this.chunk.buffer, [this.chunk.buffer]);
    this.chunk = new Int16Array(CHUNK_SAMPLES);
    this.length = 0;
  }
}

registerProcessor('microphone', MicrophoneProcessor);

export {};
