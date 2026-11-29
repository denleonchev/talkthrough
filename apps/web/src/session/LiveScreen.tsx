import { SCREEN_SIZE } from '@talkthrough/shared';
import { useLiveFrames } from './useLiveFrames';

export function LiveScreen({ hidden }: { hidden: boolean }) {
  const canvasRef = useLiveFrames();

  return (
    <canvas ref={canvasRef} {...SCREEN_SIZE} hidden={hidden} role="img" aria-label="Live browser screen, view only" />
  );
}
