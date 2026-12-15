const GZIP_MAGIC_0 = 0x1f;
const GZIP_MAGIC_1 = 0x8b;
const MIN_COMPRESS_BYTES = 48;
const MIN_SAVINGS_BYTES = 24;

export function isGzip(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === GZIP_MAGIC_0 && bytes[1] === GZIP_MAGIC_1;
}

export function compressionSupported(): boolean {
  return (
    typeof CompressionStream !== "undefined" &&
    typeof DecompressionStream !== "undefined" &&
    typeof Blob !== "undefined" &&
    typeof Response !== "undefined"
  );
}

export async function gzipBytes(bytes: Uint8Array): Promise<Uint8Array> {
  if (!compressionSupported()) {
    throw new Error("This browser does not support CompressionStream.");
  }
  const stream = new Blob([bytes as unknown as BlobPart])
    .stream()
    .pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function gunzipBytes(bytes: Uint8Array): Promise<Uint8Array> {
  if (!compressionSupported()) {
    throw new Error("This browser does not support DecompressionStream.");
  }
  const stream = new Blob([bytes as unknown as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export interface PackedBytes {
  bytes: Uint8Array;
  compressed: boolean;
  originalBytes: number;
}

/**
 * Compresses a payload only when it produces a meaningful saving. Already
 * compressed files (JPEG, ZIP, PDF internals) are left untouched.
 */
export async function maybeCompress(bytes: Uint8Array): Promise<PackedBytes> {
  const originalBytes = bytes.length;
  if (!compressionSupported() || originalBytes < MIN_COMPRESS_BYTES) {
    return { bytes, compressed: false, originalBytes };
  }
  try {
    const compressed = await gzipBytes(bytes);
    if (compressed.length + MIN_SAVINGS_BYTES < originalBytes) {
      return { bytes: compressed, compressed: true, originalBytes };
    }
  } catch {
    // Fall through to the uncompressed payload.
  }
  return { bytes, compressed: false, originalBytes };
}

export async function maybeDecompress(bytes: Uint8Array): Promise<Uint8Array> {
  if (!isGzip(bytes)) return bytes;
  return gunzipBytes(bytes);
}
