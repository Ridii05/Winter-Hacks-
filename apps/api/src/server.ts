import { networkInterfaces } from "node:os";
import { serve } from "@hono/node-server";
import { createRuntime } from "./runtime";

function lanAddresses(): string[] {
  const addresses: string[] = [];
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal) addresses.push(entry.address);
    }
  }
  return addresses;
}

async function main() {
  const runtime = await createRuntime();
  const { config } = runtime;

  const server = serve(
    { fetch: runtime.app.fetch, port: config.port, hostname: "0.0.0.0" },
    () => {
      console.log("");
      console.log("  🎁  Secret Santa, Sorted — API");
      console.log(`  Local:   http://localhost:${config.port}`);
      for (const address of lanAddresses()) {
        console.log(`  Phone:   http://${address}:${config.port}  ← use this on the same Wi-Fi`);
      }
      console.log(
        `  Mode:    storage=${config.storage} · ai=${
          config.bedrockEnabled && config.awsCredentials
            ? "bedrock"
            : config.geminiApiKey
              ? "gemini"
              : "offline"
        } · demoAuth=${config.allowDemoAuth}`,
      );
      console.log("  Demo:    room WINTER26 is seeded. Try GET /api/health");
      console.log("");
    },
  );

  server.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EADDRINUSE") {
      console.error(
        `Port ${config.port} is already in use. Stop the other process or set PORT in .env.`,
      );
    } else {
      console.error("API server error:", error);
    }
    process.exit(1);
  });
}

main().catch((error) => {
  console.error("Failed to start API:", error);
  process.exit(1);
});
