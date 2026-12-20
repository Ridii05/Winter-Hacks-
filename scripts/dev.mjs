#!/usr/bin/env node
/**
 * One-command local dev for Secret Santa, Sorted.
 *
 *   npm run dev
 *
 * Starts:
 *   1. The API on 0.0.0.0:4000 (so phones on the same Wi-Fi can reach it)
 *   2. Expo / Metro in LAN mode (QR code for Expo Go + press "w" for browser)
 *
 * No AWS credentials, no cloud services, no extra packages.
 */
import { spawn } from "node:child_process";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const isWindows = process.platform === "win32";
const apiPort = Number(process.env.PORT || 4000);
const expoPort = Number(process.env.EXPO_PORT || 8081);

function pickLanAddress() {
  const candidates = [];
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family !== "IPv4" || entry.internal) continue;
      if (entry.address.startsWith("169.254.")) continue; // link-local / no DHCP
      candidates.push(entry.address);
    }
  }
  // Prefer typical private LAN ranges (home Wi-Fi / hotspot) over VPN or Docker adapters.
  const preferred = candidates.find(
    (address) =>
      address.startsWith("192.168.") ||
      address.startsWith("10.") ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(address),
  );
  return preferred ?? candidates[0] ?? null;
}

const lan = pickLanAddress();
const apiLocal = `http://localhost:${apiPort}`;
const apiLan = lan ? `http://${lan}:${apiPort}` : null;

console.log("");
console.log("  🎁  Secret Santa, Sorted — local dev");
console.log("  ─────────────────────────────────────────────────────────────");
console.log(`  API (this computer):  ${apiLocal}`);
if (apiLan) {
  console.log(`  API (same Wi-Fi):     ${apiLan}`);
} else {
  console.log("  API (same Wi-Fi):     no LAN IPv4 found — use localhost or set EXPO_PUBLIC_API_URL");
}
console.log(`  Web (after pressing w): http://localhost:${expoPort}`);
console.log("  Phone: scan the Expo QR code with Expo Go on the same Wi-Fi.");
console.log("  Demo:  tap “Launch the WINTER26 demo” — no AWS credentials needed.");
if (apiLan) {
  console.log(`  Override: EXPO_PUBLIC_API_URL=${apiLan} (the app auto-detects this from Expo).`);
}
console.log("  ─────────────────────────────────────────────────────────────");
console.log("");

const children = [];
let shuttingDown = false;

function spawnChild(label, command, options = {}) {
  // On Windows npm/npx are .cmd shims; spawning through cmd.exe avoids EINVAL
  // and also works on machines where PowerShell blocks npm.ps1.
  const cwd = options.cwd ?? root;
  const child = isWindows
    ? spawn(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", command], {
        cwd,
        stdio: "inherit",
        env: { ...process.env, ...options.env },
      })
    : spawn("sh", ["-c", command], {
        cwd,
        stdio: "inherit",
        env: { ...process.env, ...options.env },
      });
  child.on("error", (error) => {
    console.error(`[${label}] failed to start:`, error.message);
    shutdown(1);
  });
  child.on("exit", (code, signal) => {
    if (shuttingDown) return;
    console.error(`[${label}] exited (${signal ?? code ?? "unknown"}). Stopping the other process…`);
    shutdown(code ?? 1);
  });
  children.push(child);
  return child;
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (child.exitCode !== null || child.killed) continue;
    try {
      if (isWindows && child.pid) {
        // Kill the whole tree (cmd.exe → npm/tsx/Expo) on Windows.
        spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
          stdio: "ignore",
          windowsHide: true,
        }).on("exit", () => {});
      } else {
        child.kill("SIGTERM");
      }
    } catch {
      // The process may already be gone.
    }
  }
  if (!isWindows) {
    setTimeout(() => process.exit(code), 250).unref();
  } else {
    setTimeout(() => process.exit(code), 600).unref();
  }
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

spawnChild("api", "npx tsx watch apps/api/src/server.ts");
const expoCommand = `npx expo start --lan --port ${expoPort}`;
spawnChild("mobile", expoCommand, { cwd: path.join(root, "apps/mobile") });
