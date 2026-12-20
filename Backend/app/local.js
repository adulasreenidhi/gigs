import { mkdirSync } from "node:fs";
import { spawn } from "node:child_process";
mkdirSync(".mongo", { recursive: true });
const child = spawn(
  "mongod",
  [
    "--dbpath",
    ".mongo",
    "--bind_ip",
    "127.0.0.1",
    "--port",
    "27027",
    "--logpath",
    ".mongo/server.log",
    "--logappend",
  ],
  { stdio: "inherit" },
);
child.on("error", console.error);
child.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
