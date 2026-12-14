import { useEffect, useRef } from "react";
import type { PixelBuffer } from "../lib/stego";

const TINTS: Array<[number, number, number]> = [
  [255, 96, 74],
  [129, 196, 132],
  [96, 164, 228],
];

interface BitPlaneViewProps {
  pixels: PixelBuffer;
  channel: number;
}

export function BitPlaneView({ pixels, channel }: BitPlaneViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const maxWidth = 520;
    const scale = Math.min(1, maxWidth / pixels.width, 420 / pixels.height);
    const width = Math.max(1, Math.round(pixels.width * scale));
    const height = Math.max(1, Math.round(pixels.height * scale));
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return;
    const image = context.createImageData(width, height);
    const tint = TINTS[channel] ?? TINTS[0];
    for (let y = 0; y < height; y += 1) {
      const sourceY = Math.min(pixels.height - 1, Math.floor(y / scale));
      for (let x = 0; x < width; x += 1) {
        const sourceX = Math.min(pixels.width - 1, Math.floor(x / scale));
        const source = (sourceY * pixels.width + sourceX) * 4 + channel;
        const bit = pixels.data[source] & 1;
        const target = (y * width + x) * 4;
        image.data[target] = bit ? tint[0] : 18;
        image.data[target + 1] = bit ? tint[1] : 24;
        image.data[target + 2] = bit ? tint[2] : 27;
        image.data[target + 3] = 255;
      }
    }
    context.putImageData(image, 0, 0);
  }, [pixels, channel]);

  return (
    <div className="bitplane-frame">
      <canvas ref={canvasRef} aria-label={`Bit plane for ${["red", "green", "blue"][channel]} channel`} />
      <span className="bitplane-caption">
        {["R", "G", "B"][channel]} · bit 0 · {pixels.width}×{pixels.height} sampled
      </span>
    </div>
  );
}
