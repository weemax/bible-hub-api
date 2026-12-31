#!/usr/bin/env node
import { VERSION } from "../dist/version.js";

process.stdout.on("error", (err) => {
  if (err && typeof err === "object" && "code" in err && err.code === "EPIPE") {
    process.exit(0);
  }
  throw err;
});

const args = process.argv.slice(2);
if (
  args.length === 1 &&
  (args[0] === "-v" || args[0] === "-V" || args[0] === "--version")
) {
  process.stdout.write(`${VERSION}\n`);
  process.exit(0);
}

if (args.length === 1 && args[0] === "mcp") {
  const { startMcpServer } = await import("../dist/mcp/index.js");
  await startMcpServer();
} else {
  const { main } = await import("../dist/cli/index.js");
  process.exitCode = await main(args);
}
