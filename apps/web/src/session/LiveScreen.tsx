import { useEffect, useRef } from 'react';

export function LiveScreen({ frame }: { frame: Blob }) {
  const imageRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const url = URL.createObjectURL(frame);
    if (imageRef.current) imageRef.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [frame]);

  return <img ref={imageRef} alt="Live browser screen, view only" />;
}
