import type { AudioChunk } from '@talkthrough/shared';
import { useEffect, useEffectEvent } from 'react';
import microphoneWorkletUrl from './microphone.worklet.ts?worker&url';

export function useMicrophoneAudio(stream: MediaStream | null, onAudio: (chunk: AudioChunk) => void) {
  const handleAudio = useEffectEvent(onAudio);

  useEffect(() => {
    if (!stream) return;

    const context = new AudioContext();
    const source = context.createMediaStreamSource(stream);
    let processor: AudioWorkletNode | null = null;
    let isActive = true;

    const startProcessor = async () => {
      await context.audioWorklet.addModule(microphoneWorkletUrl);
      if (!isActive) return;
      processor = new AudioWorkletNode(context, 'microphone', {
        numberOfOutputs: 0,
        channelCount: 1,
        channelCountMode: 'explicit',
      });
      processor.port.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
        handleAudio({ pcm: data, sampleRate: context.sampleRate });
      };
      source.connect(processor);
    };
    startProcessor().catch((error: unknown) => {
      if (isActive) console.error('Could not read the microphone audio', error);
    });

    return () => {
      isActive = false;
      if (processor) processor.port.onmessage = null;
      source.disconnect();
      void context.close();
    };
  }, [stream]);
}
