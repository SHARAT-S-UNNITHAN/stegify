import { useCallback, useEffect, useRef, useState } from "react";
import { loadImageFile, releaseImage, type LoadedImage } from "../lib/image";

export function useLoadedImage() {
  const [image, setImage] = useState<LoadedImage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const imageRef = useRef<LoadedImage | null>(null);
  const requestRef = useRef(0);

  const load = useCallback(async (file: File) => {
    const request = requestRef.current + 1;
    requestRef.current = request;
    setLoading(true);
    setError(null);
    try {
      const next = await loadImageFile(file);
      if (requestRef.current !== request) {
        releaseImage(next);
        return;
      }
      releaseImage(imageRef.current);
      imageRef.current = next;
      setImage(next);
    } catch (cause) {
      if (requestRef.current !== request) return;
      setError(cause instanceof Error ? cause.message : "Could not read that image.");
    } finally {
      if (requestRef.current === request) setLoading(false);
    }
  }, []);

  const clear = useCallback(() => {
    requestRef.current += 1;
    releaseImage(imageRef.current);
    imageRef.current = null;
    setImage(null);
    setError(null);
    setLoading(false);
  }, []);

  useEffect(
    () => () => {
      requestRef.current += 1;
      releaseImage(imageRef.current);
      imageRef.current = null;
    },
    [],
  );

  return { image, loading, error, load, clear, setError };
}
