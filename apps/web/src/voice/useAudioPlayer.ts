import type { AudioChunk } from '@talkthrough/shared';
import { useCallback, useEffect, useRef, useState } from 'react';

const MAX_SAMPLE = 32_767;
const START_DELAY_SECONDS = 0.1;

const toAudioBuffer = (context: AudioContext, { pcm, sampleRate }: AudioChunk) => {
  const pcmBuffer = pcm instanceof ArrayBuffer ? pcm : pcm.slice().buffer;
  const samples = Float32Array.from(new Int16Array(pcmBuffer), (sample) => sample / MAX_SAMPLE);
  const buffer = context.createBuffer(1, samples.length, sampleRate);
  buffer.copyToChannel(samples, 0);
  return buffer;
};

export function useAudioPlayer() {
  const contextRef = useRef<AudioContext | null>(null);
  const nextStartRef = useRef(0);
  const lastSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  const stop = useCallback(() => {
    void contextRef.current?.close();
    contextRef.current = null;
    nextStartRef.current = 0;
    lastSourceRef.current = null;
    setIsPlaying(false);
  }, []);

  const play = useCallback((chunk: AudioChunk) => {
    const context = (contextRef.current ??= new AudioContext());
    const source = context.createBufferSource();
    source.buffer = toAudioBuffer(context, chunk);
    source.connect(context.destination);

    const isQueueEmpty = nextStartRef.current <= context.currentTime;
    const startAt = isQueueEmpty ? context.currentTime + START_DELAY_SECONDS : nextStartRef.current;
    source.start(startAt);
    nextStartRef.current = startAt + source.buffer.duration;

    lastSourceRef.current = source;
    source.onended = () => {
      if (source === lastSourceRef.current) setIsPlaying(false);
    };
    setIsPlaying(true);
  }, []);

  useEffect(() => stop, [stop]);

  return { isPlaying, play, stop };
}
