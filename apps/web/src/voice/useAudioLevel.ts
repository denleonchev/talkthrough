import { useEffect, useState } from 'react';

const QUIETEST_DECIBELS = -80;
const MAX_VOLUME = 255;

export function useAudioLevel(stream: MediaStream) {
  const [level, setLevel] = useState(0);

  useEffect(() => {
    const context = new AudioContext();
    const source = context.createMediaStreamSource(stream);
    const analyser = new AnalyserNode(context, { fftSize: 256, minDecibels: QUIETEST_DECIBELS });
    const frequencyVolumes = new Uint8Array(analyser.frequencyBinCount);
    let animationFrame = 0;

    const updateLevel = () => {
      analyser.getByteFrequencyData(frequencyVolumes);
      setLevel(Math.max(...frequencyVolumes) / MAX_VOLUME);
      animationFrame = requestAnimationFrame(updateLevel);
    };
    source.connect(analyser);
    updateLevel();

    return () => {
      cancelAnimationFrame(animationFrame);
      source.disconnect();
      void context.close();
    };
  }, [stream]);

  return level;
}
