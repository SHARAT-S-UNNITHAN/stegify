import type { PixelBuffer } from "./stego";

export interface LoadedImage {
  file: File;
  name: string;
  type: string;
  size: number;
  width: number;
  height: number;
  pixels: PixelBuffer;
  previewUrl: string;
}

export async function loadImageFile(file: File): Promise<LoadedImage> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Choose an image file (PNG, JPEG, or WebP).");
  }
  const previewUrl = URL.createObjectURL(file);
  const image = new Image();
  image.src = previewUrl;
  try {
    await image.decode();
  } catch {
    URL.revokeObjectURL(previewUrl);
    throw new Error("That image could not be decoded by this browser.");
  }

  if (!image.naturalWidth || !image.naturalHeight) {
    URL.revokeObjectURL(previewUrl);
    throw new Error("Image has no readable dimensions.");
  }

  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) {
    URL.revokeObjectURL(previewUrl);
    throw new Error("Canvas 2D is unavailable.");
  }

  // Flatten transparency onto white. PNG encoders may discard RGB data stored
  // under fully transparent pixels, which would silently destroy a payload.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0);
  const imageData = context.getImageData(0, 0, canvas.width, canvas.height);

  return {
    file,
    name: file.name,
    type: file.type,
    size: file.size,
    width: canvas.width,
    height: canvas.height,
    pixels: {
      width: canvas.width,
      height: canvas.height,
      data: imageData.data,
    },
    previewUrl,
  };
}

export async function pixelsToPngBlob(pixels: PixelBuffer): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = pixels.width;
  canvas.height = pixels.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is unavailable.");
  context.putImageData(
    new ImageData(
      pixels.data as unknown as Uint8ClampedArray<ArrayBuffer>,
      pixels.width,
      pixels.height,
    ),
    0,
    0,
  );
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob) throw new Error("The browser could not encode the output PNG.");
  return blob;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2_000);
}

export function downloadText(text: string, filename: string): void {
  downloadBlob(new Blob([text], { type: "text/plain;charset=utf-8" }), filename);
}

export function downloadJson(value: unknown, filename: string): void {
  downloadBlob(
    new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
    filename,
  );
}

export function releaseImage(image: LoadedImage | null): void {
  if (image) URL.revokeObjectURL(image.previewUrl);
}
