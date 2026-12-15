import { useEffect, useRef } from "react";
import type { PixelBuffer } from "../lib/stego";

interface DiffHeatmapProps {
  original: PixelBuffer;
  modified: PixelBuffer;
}

export function DiffHeatmap({ original, modified }: DiffHeatmapProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = original.width;
    canvas.height = original.height;
    const context = canvas.getContext("2d");
    if (!context) return;

    const image = context.createImageData(original.width, original.height);
    const source = original.data;
    const target = modified.data;
    for (let pixel = 0; pixel < original.width * original.height; pixel += 1) {
      const index = pixel * 4;
      const delta = Math.max(
        Math.abs(source[index] - target[index]),
        Math.abs(source[index + 1] - target[index + 1]),
        Math.abs(source[index + 2] - target[index + 2]),
      );
      if (delta === 0) {
        image.data[index] = 18;
        image.data[index + 1] = 24;
        image.data[index + 2] = 48;
        image.data[index + 3] = 255;
      } else {
        const heat = Math.min(1, delta / 3);
        image.data[index] = 255;
        image.data[index + 1] = Math.round(196 - heat * 120);
        image.data[index + 2] = Math.round(120 - heat * 90);
        image.data[index + 3] = 255;
      }
    }
    context.putImageData(image, 0, 0);
  }, [original, modified]);

  return (
    <figure className="diff-figure">
      <canvas ref={canvasRef} className="diff-canvas" aria-label="Pixel change map" />
      <figcaption>
        Bright pixels were modified. LSB matching keeps most changes to ±1; a solid
        dark field means no channel was touched.
      </figcaption>
    </figure>
  );
}
