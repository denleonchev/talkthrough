import { type Jpeg, SocketEvent } from '@talkthrough/shared';
import { useEffect, useRef } from 'react';
import { getSocket } from './socket';

export function useLiveFrames() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const socket = getSocket();
    let queue = Promise.resolve();

    const draw = async (jpeg: Jpeg) => {
      const image = await createImageBitmap(new Blob([jpeg], { type: 'image/jpeg' }));
      canvasRef.current?.getContext('2d')?.drawImage(image, 0, 0);
      image.close();
    };
    const handleFrame = (jpeg: Jpeg, confirm: () => void) => {
      queue = queue
        .then(() => draw(jpeg))
        .catch((error: unknown) => console.error('Could not draw a frame', error))
        .finally(confirm);
    };

    socket.on(SocketEvent.Frame, handleFrame);
    return () => {
      socket.off(SocketEvent.Frame, handleFrame);
    };
  }, []);

  return canvasRef;
}
