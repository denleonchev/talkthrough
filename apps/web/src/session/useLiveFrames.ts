import { type Jpeg, SocketEvent } from '@talkthrough/shared';
import { useEffect, useRef } from 'react';
import { getSocket } from './socket';

export function useLiveFrames() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const socket = getSocket();

    const handleFrame = async (jpeg: Jpeg) => {
      const image = await createImageBitmap(new Blob([jpeg], { type: 'image/jpeg' }));
      canvasRef.current?.getContext('2d')?.drawImage(image, 0, 0);
      image.close();
    };

    socket.on(SocketEvent.Frame, handleFrame);
    return () => {
      socket.off(SocketEvent.Frame, handleFrame);
    };
  }, []);

  return canvasRef;
}
