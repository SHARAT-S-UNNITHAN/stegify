import { spawn } from "node:child_process";
import { resolve } from "node:path";

const port = process.env.PREVIEW_PORT || "4173";
const baseUrl = `http://127.0.0.1:${port}`;
const viteBin = resolve("node_modules/vite/bin/vite.js");

const preview = spawn(
  process.execPath,
  [viteBin, "preview", "--port", port, "--host", "127.0.0.1", "--strictPort"],
  { stdio: ["ignore", "inherit", "inherit"] },
);

function stopPreview() {
  if (!preview.killed) preview.kill("SIGTERM");
}

async function waitForServer(timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(baseUrl, { signal: AbortSignal.timeout(1_500) });
      if (response.ok) return;
    } catch {
      // The server is still starting.
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 250));
  }
  throw new Error(`preview server did not start at ${baseUrl}`);
}

try {
  await waitForServer();
  console.log(`preview ready at ${baseUrl}`);

  const result = await new Promise((resolveRun) => {
    const child = spawn(process.execPath, ["scripts/verify.mjs"], {
      stdio: "inherit",
      env: { ...process.env, PREVIEW_URL: baseUrl },
    });
    child.on("exit", (code) => resolveRun(code ?? 1));
    child.on("error", () => resolveRun(1));
  });

  if (result !== 0) process.exitCode = result;
} finally {
  stopPreview();
}
