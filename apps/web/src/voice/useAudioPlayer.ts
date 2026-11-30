import type { AudioChunk } from '@talkthrough/shared';
import { useCallback, useEffect, useRef } from 'react';

const MAX_SAMPLE = 32_767;

const toAudioBuffer = (context: AudioContext, { pcm, sampleRate }: AudioChunk) => {
  const samples = Float32Array.from(new Int16Array(pcm), (sample) => sample / MAX_SAMPLE);
  const buffer = context.createBuffer(1, samples.length, sampleRate);
  buffer.copyToChannel(samples, 0);
  return buffer;
};

export function useAudioPlayer() {
  const contextRef = useRef<AudioContext | null>(null);
  const nextStartRef = useRef(0);

  const stop = useCallback(() => {
    void contextRef.current?.close();
    contextRef.current = null;
    nextStartRef.current = 0;
  }, []);

  const play = useCallback((chunk: AudioChunk) => {
    const context = (contextRef.current ??= new AudioContext());
    const source = context.createBufferSource();
    source.buffer = toAudioBuffer(context, chunk);
    source.connect(context.destination);

    const startAt = Math.max(nextStartRef.current, context.currentTime);
    source.start(startAt);
    nextStartRef.current = startAt + source.buffer.duration;
  }, []);

  useEffect(() => stop, [stop]);

  return { play, stop };
}
