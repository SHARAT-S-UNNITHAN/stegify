import { asciiPreview, toHex } from "./bytes";
import type { ForensicReport } from "./forensics";
import { sha256HexAsync } from "./hash";
import type { LoadedImage } from "./image";
import { createZip, type ZipEntry } from "./zip";

export interface CustodyFields {
  caseId: string;
  examiner: string;
  location: string;
  notes: string;
}

export interface EvidenceBundle {
  blob: Blob;
  filename: string;
  manifest: EvidenceManifest;
}

export interface EvidenceManifest {
  tool: "Stegify Forensic Workbench";
  formatVersion: 1;
  exportedAt: string;
  custody: CustodyFields & { collectedAt: string };
  subject: {
    name: string;
    type: string;
    size: number;
    width: number;
    height: number;
    sha256: string;
  };
  analysis: {
    verdict: ForensicReport["verdict"];
    verdictLabel: string;
    anomalyScore: number;
    probeMode: ForensicReport["probeMode"];
    header: ForensicReport["header"];
    payloadBytes: number | null;
    crcValid: boolean | null;
    rsRate: number;
    spaRate: number;
    lsbRatio: number;
    channels: ForensicReport["channels"];
  };
  files: Array<{ path: string; bytes: number; sha256: string }>;
}

const encoder = new TextEncoder();

function jsonBytes(value: unknown): Uint8Array {
  return encoder.encode(`${JSON.stringify(value, null, 2)}\n`);
}

function reportForExport(report: ForensicReport): Record<string, unknown> {
  return {
    ...report,
    preview: toHex(report.preview),
    previewAscii: asciiPreview(report.preview),
  };
}

function safeName(name: string): string {
  return (
    name
      .replace(/[^\w.\-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "evidence"
  );
}

/**
 * Builds a portable, store-only ZIP evidence bundle: original carrier bytes,
 * machine-readable analysis, custody record, and a SHA-256 checksum ledger.
 */
export async function buildEvidenceBundle(
  image: LoadedImage,
  report: ForensicReport,
  custody: CustodyFields,
  verdictLabel: string,
): Promise<EvidenceBundle> {
  const collectedAt = new Date().toISOString();
  const originalBytes = new Uint8Array(await image.file.arrayBuffer());
  const imageHash = await sha256HexAsync(originalBytes);
  const subjectName = `original/${safeName(image.name)}`;

  const entries: ZipEntry[] = [];
  entries.push({ name: subjectName, data: originalBytes });

  const reportJson = jsonBytes(reportForExport(report));
  entries.push({ name: "analysis/report.json", data: reportJson });

  const readme = [
    "STEGIFY FORENSIC EVIDENCE BUNDLE",
    "",
    `Case: ${custody.caseId || "unspecified"}`,
    `Examiner: ${custody.examiner || "unspecified"}`,
    `Location: ${custody.location || "unspecified"}`,
    `Collected: ${collectedAt}`,
    `Carrier: ${image.name} (${image.type || "unknown type"})`,
    `Carrier SHA-256: ${imageHash}`,
    `Verdict: ${verdictLabel}`,
    `Anomaly index: ${report.anomalyScore}/100`,
    `Probe mode: ${report.probeMode}`,
    `RS estimate: ${(report.rsRate * 100).toFixed(2)}%`,
    `SPA estimate: ${(report.spaRate * 100).toFixed(2)}%`,
    "",
    "Custody notes:",
    custody.notes || "(none recorded)",
    "",
    "All analysis was performed locally in the browser. No image or payload was uploaded.",
    "This bundle is not a legal certification; it records the state of the file and the",
    "tool's heuristic findings at export time.",
    "",
  ].join("\n");
  entries.push({ name: "CUSTODY.txt", data: encoder.encode(readme) });

  const fileRecords: EvidenceManifest["files"] = [];
  for (const entry of entries) {
    fileRecords.push({
      path: entry.name,
      bytes: entry.data.length,
      sha256: await sha256HexAsync(entry.data),
    });
  }

  const manifest: EvidenceManifest = {
    tool: "Stegify Forensic Workbench",
    formatVersion: 1,
    exportedAt: collectedAt,
    custody: { ...custody, collectedAt },
    subject: {
      name: image.name,
      type: image.type,
      size: image.size,
      width: image.width,
      height: image.height,
      sha256: imageHash,
    },
    analysis: {
      verdict: report.verdict,
      verdictLabel,
      anomalyScore: report.anomalyScore,
      probeMode: report.probeMode,
      header: report.header,
      payloadBytes: report.payloadBytes,
      crcValid: report.crcValid,
      rsRate: report.rsRate,
      spaRate: report.spaRate,
      lsbRatio: report.lsbRatio,
      channels: report.channels,
    },
    files: fileRecords,
  };

  entries.push({ name: "manifest.json", data: jsonBytes(manifest) });
  entries.push({
    name: "SHA256SUMS.txt",
    data: encoder.encode(
      `${fileRecords
        .map((record) => `${record.sha256}  ${record.path}`)
        .join("\n")}\n${await sha256HexAsync(jsonBytes(manifest))}  manifest.json\n`,
    ),
  });

  const zip = createZip(entries);
  return {
    blob: new Blob([zip as unknown as BlobPart], { type: "application/zip" }),
    filename: `${safeName(custody.caseId || image.name)}-evidence.zip`,
    manifest,
  };
}
