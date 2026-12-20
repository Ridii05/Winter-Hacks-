import { createRuntime } from "./runtime";

async function main() {
  const runtime = await createRuntime();
  const args = new Set(process.argv.slice(2));

  if (args.has("--draw") || args.has("--launch")) {
    const room = await runtime.service.launchDemo();
    console.log("WINTER26 is ready with the draw complete, chat seeded, and gifts in motion.");
    console.log(`Participants: ${room.participants.length}`);
    console.log("Open the app and launch the WINTER26 demo room.");
  } else {
    const room = await runtime.service.resetDemo();
    console.log(`WINTER26 reset to a fresh lobby (${room.participants.length} participants).`);
  }
  console.log(`Data file: ${runtime.config.dataFile}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
