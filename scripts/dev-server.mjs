// Starts the offline dev server for the smoke test and the demo recording (Windows and POSIX).
import { spawn, spawnSync } from "node:child_process";

const isWin = process.platform === "win32";
export const PORT = 8797;

export async function up(url) {
  try {
    return (await fetch(`${url}/api/health`)).ok;
  } catch {
    return false;
  }
}

let server;

/** Returns the base URL; reuses a server already on the port, otherwise starts `wrangler dev` offline. */
export async function startServer() {
  const url = `http://localhost:${PORT}`;
  if (await up(url)) return url;
  // On Windows npx is a .cmd file, which spawn only runs through a shell.
  server = spawn("npx", ["wrangler", "dev", "-c", "wrangler.offline.jsonc", "--port", String(PORT)], {
    stdio: ["ignore", "pipe", "pipe"],
    detached: !isWin,
    shell: isWin,
  });
  let log = "";
  let failed;
  server.on("error", (err) => (failed = err));
  server.stdout.on("data", (d) => (log += d));
  server.stderr.on("data", (d) => (log += d));
  for (let i = 0; i < 120; i++) {
    if (failed) throw new Error(`could not start the offline server: ${failed.message}`);
    if (await up(url)) return url;
    await new Promise((r) => setTimeout(r, 500));
  }
  stopServer();
  throw new Error(`offline server did not start:\n${log.slice(-2000)}`);
}

export function stopServer() {
  if (!server?.pid) return;
  try {
    if (isWin) spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"], { stdio: "ignore" });
    else process.kill(-server.pid, "SIGTERM");
  } catch {
    // already gone
  }
  server = undefined;
}
