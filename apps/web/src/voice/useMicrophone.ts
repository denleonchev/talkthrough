import { useCallback, useEffect, useRef, useState } from 'react';

export type MicrophoneStatus = 'off' | 'starting' | 'on';

const ERROR_MESSAGES: Record<string, string> = {
  NotAllowedError: 'The microphone is blocked. Allow it for this site in your browser or system settings, then try again.',
  NotFoundError: 'No microphone found. Connect one and try again.',
  NotReadableError: 'Could not use the microphone. Another app may be using it. Close that app and try again.',
};
const UNSUPPORTED_MESSAGE = 'This page cannot use the microphone. Open it over HTTPS in a current browser.';
const UNKNOWN_ERROR_MESSAGE = 'Could not start the microphone. Please try again.';
const DISCONNECTED_MESSAGE = 'The microphone was disconnected. Check it and try again.';

const stopTracks = (stream: MediaStream | null) => stream?.getTracks().forEach((track) => track.stop());

export function useMicrophone() {
  const [status, setStatus] = useState<MicrophoneStatus>('off');
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const requestRef = useRef(0);

  const release = useCallback(() => {
    requestRef.current++;
    stopTracks(streamRef.current);
    streamRef.current = null;
  }, []);

  useEffect(() => release, [release]);

  const stop = useCallback(() => {
    release();
    setStream(null);
    setStatus('off');
  }, [release]);

  const start = useCallback(async () => {
    release();
    const request = requestRef.current;
    const isCurrent = () => request === requestRef.current;
    setError(null);
    if (!navigator.mediaDevices) {
      setError(UNSUPPORTED_MESSAGE);
      return;
    }

    setStatus('starting');
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (!isCurrent()) {
        stopTracks(newStream);
        return;
      }
      newStream.getAudioTracks()[0]?.addEventListener('ended', () => {
        if (!isCurrent()) return;
        stop();
        setError(DISCONNECTED_MESSAGE);
      });
      streamRef.current = newStream;
      setStream(newStream);
      setStatus('on');
    } catch (reason) {
      if (!isCurrent()) return;
      console.error('Could not start the microphone', reason);
      stop();
      setError(ERROR_MESSAGES[(reason as Error).name] ?? UNKNOWN_ERROR_MESSAGE);
    }
  }, [release, stop]);

  return { status, stream, error, start, stop };
}
