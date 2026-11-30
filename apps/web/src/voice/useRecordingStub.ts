import type { AudioChunk } from '@talkthrough/shared';
import { useRef } from 'react';
import { useAudioPlayer } from './useAudioPlayer';
import { useMicrophoneAudio } from './useMicrophoneAudio';

const MAX_RECORDING_SECONDS = 30;

const getSeconds = ({ pcm, sampleRate }: AudioChunk) => pcm.byteLength / Int16Array.BYTES_PER_ELEMENT / sampleRate;

export function useRecordingStub(stream: MediaStream | null) {
  const recordingRef = useRef<AudioChunk[]>([]);
  const player = useAudioPlayer();

  useMicrophoneAudio(stream, (chunk) => {
    const seconds = recordingRef.current.reduce((sum, recorded) => sum + getSeconds(recorded), 0);
    if (seconds < MAX_RECORDING_SECONDS) recordingRef.current.push(chunk);
  });

  const clearRecording = () => {
    player.stop();
    recordingRef.current = [];
  };

  const playRecording = () => recordingRef.current.forEach(player.play);

  return { clearRecording, playRecording };
}
