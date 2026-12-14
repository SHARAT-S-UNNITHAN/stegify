export type PayloadKind = "text" | "files";

export interface PayloadEntry {
  name: string;
  mime: string;
  data: Uint8Array;
}

export interface PayloadManifest {
  kind: PayloadKind;
  entries: PayloadEntry[];
}

const FORMAT_VERSION = 1;
const KIND_TEXT = 0;
const KIND_FILES = 1;
const MAX_ENTRIES = 64;
const MAX_NAME_BYTES = 512;
const MAX_MIME_BYTES = 160;

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

export function encodeManifest(manifest: PayloadManifest): Uint8Array {
  if (manifest.entries.length === 0) {
    throw new Error("The payload is empty.");
  }
  if (manifest.entries.length > MAX_ENTRIES) {
    throw new Error(`A single payload can hold at most ${MAX_ENTRIES} files.`);
  }

  const encoded = manifest.entries.map((entry) => {
    const name = encoder.encode(entry.name);
    const mime = encoder.encode(entry.mime);
    if (name.length > MAX_NAME_BYTES) throw new Error("A filename is too long.");
    if (mime.length > MAX_MIME_BYTES) throw new Error("A MIME type is too long.");
    return { name, mime, data: entry.data };
  });

  const total =
    4 +
    encoded.reduce(
      (sum, entry) => sum + 8 + entry.name.length + entry.mime.length + entry.data.length,
      0,
    );
  const bytes = new Uint8Array(total);
  const view = new DataView(bytes.buffer);
  bytes[0] = FORMAT_VERSION;
  bytes[1] = manifest.kind === "text" ? KIND_TEXT : KIND_FILES;
  view.setUint16(2, encoded.length, false);

  let offset = 4;
  for (const entry of encoded) {
    view.setUint16(offset, entry.name.length, false);
    view.setUint16(offset + 2, entry.mime.length, false);
    view.setUint32(offset + 4, entry.data.length, false);
    offset += 8;
    bytes.set(entry.name, offset);
    offset += entry.name.length;
    bytes.set(entry.mime, offset);
    offset += entry.mime.length;
    bytes.set(entry.data, offset);
    offset += entry.data.length;
  }
  return bytes;
}

export function decodeManifest(bytes: Uint8Array): PayloadManifest {
  if (bytes.length < 4) throw new Error("Payload manifest is truncated.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes[0] !== FORMAT_VERSION) {
    throw new Error(`Unsupported payload manifest version ${bytes[0]}.`);
  }
  const kind: PayloadKind = bytes[1] === KIND_TEXT ? "text" : "files";
  const count = view.getUint16(2, false);
  if (count < 1 || count > MAX_ENTRIES) {
    throw new Error("Payload manifest has an invalid entry count.");
  }

  const entries: PayloadEntry[] = [];
  let offset = 4;
  for (let index = 0; index < count; index += 1) {
    if (offset + 8 > bytes.length) throw new Error("Payload manifest is truncated.");
    const nameLength = view.getUint16(offset, false);
    const mimeLength = view.getUint16(offset + 2, false);
    const dataLength = view.getUint32(offset + 4, false);
    offset += 8;
    if (
      nameLength > MAX_NAME_BYTES ||
      mimeLength > MAX_MIME_BYTES ||
      offset + nameLength + mimeLength + dataLength > bytes.length
    ) {
      throw new Error("Payload manifest contains an invalid entry length.");
    }
    const name = decoder.decode(bytes.subarray(offset, offset + nameLength));
    offset += nameLength;
    const mime = decoder.decode(bytes.subarray(offset, offset + mimeLength));
    offset += mimeLength;
    const data = bytes.slice(offset, offset + dataLength);
    offset += dataLength;
    entries.push({ name, mime, data });
  }
  return { kind, entries };
}

export function makeTextManifest(text: string): PayloadManifest {
  return {
    kind: "text",
    entries: [
      {
        name: "message.txt",
        mime: "text/plain;charset=utf-8",
        data: encoder.encode(text),
      },
    ],
  };
}

export function makeFileManifest(files: PayloadEntry[]): PayloadManifest {
  return {
    kind: "files",
    entries: files.map((file) => ({
      name: file.name || "payload.bin",
      mime: file.mime || "application/octet-stream",
      data: file.data,
    })),
  };
}

export function totalEntryBytes(manifest: PayloadManifest): number {
  return manifest.entries.reduce((sum, entry) => sum + entry.data.length, 0);
}

export function textOf(entry: PayloadEntry): string {
  return new TextDecoder("utf-8").decode(entry.data);
}

export function isTextEntry(entry: PayloadEntry): boolean {
  return entry.mime.startsWith("text/") || entry.mime.includes("json");
}
