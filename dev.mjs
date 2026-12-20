import { mkdirSync } from "node:fs";
import { spawn } from "node:child_process";
import { createConnection } from "node:net";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const children = new Set();
const api = "http://127.0.0.1:5000";
const web = "http://localhost:5173";

function listening(port, host = "127.0.0.1") {
  return new Promise((resolve) => {
    const socket = createConnection({ port, host });
    function finish(ok) {
      socket.destroy();
      resolve(ok);
    }
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
    socket.setTimeout(1500, () => finish(false));
  });
}
async function healthy(origin) {
  try {
    const res = await fetch(origin + "/api/health", {
      signal: AbortSignal.timeout(1500),
    });
    return res.ok && (await res.json()).ok === true;
  } catch {
    return false;
  }
}
function run(folder, ...args) {
  const child = spawn(
    args[0] === "mongod" ? args.shift() : process.execPath,
    args,
    { cwd: root + folder, stdio: "inherit" },
  );
  children.add(child);
  child.once("error", (err) => stop(1, err.message));
  child.once("exit", (code) => {
    children.delete(child);
    stop(code ?? 1, folder + " stopped.");
  });
}
function stop(code, message) {
  if (message) console.log(message);
  for (const child of children) child.kill();
  process.exit(code);
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
async function ready(origin) {
  for (let i = 0; i < 60; i++) {
    if (await healthy(origin)) return;
    await wait(500);
  }
  stop(
    1,
    "Health check failed at " +
      origin +
      "/api/health. Check the ports and startup logs above.",
  );
}

if (!(await healthy(api))) {
  if (await listening(5000))
    stop(
      1,
      "Port 5000 is busy but the API is unhealthy. Check the running server.",
    );
  if (!(await listening(27027))) {
    console.log("Starting local MongoDB on port 27027…");
    mkdirSync(root + "Backend/.mongo", { recursive: true });
    run(
      "Backend",
      "mongod",
      "--dbpath",
      ".mongo",
      "--bind_ip",
      "127.0.0.1",
      "--port",
      "27027",
      "--logpath",
      ".mongo/server.log",
      "--logappend",
    );
    for (let i = 0; i < 60 && !(await listening(27027)); i++) await wait(500);
    if (!(await listening(27027)))
      stop(1, "Check Backend/.mongo/server.log and mongod on PATH.");
  }
  run("Backend", "--env-file=.env", "app/server.js");
  await ready(api);
}
console.log("API and database ready.");
if (await healthy(web)) console.log("Reusing the running st. Gigs frontend.");
else if (!(await listening(5173, "localhost")))
  run("Frontend", "node_modules/vite/bin/vite.js");
else if (!(await healthy(web)))
  stop(
    1,
    "Port 5173 is occupied but the st. Gigs proxy is unavailable. Check the existing Vite terminal.",
  );
await ready(web);
console.log("st. Gigs ready at " + web);
