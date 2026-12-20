import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { connect } from "./db.js";
import { seed } from "./seed.js";
import { app } from "./api.js";
if (
  process.env.MONGODB_URI !== "mongodb://127.0.0.1:27027/st_gigs" ||
  process.env.HOST !== "127.0.0.1"
)
  throw Error("Demo requires default local settings");
mkdirSync(".mongo", { recursive: true });
const db = spawn("mongod", [
  "--dbpath",
  ".mongo",
  "--bind_ip",
  "127.0.0.1",
  "--port",
  "27027",
]);
process.on("exit", () => db.kill());
db.on("exit", () => {
  console.error(
    "Local MongoDB stopped. Check if npm run db is already running.",
  );
  process.exit(1);
});
db.stderr.pipe(process.stderr);
let started = false;
db.stdout.on("data", async (chunk) => {
  if (started || !chunk.includes("Waiting for connections")) return;
  started = true;
  try {
    await connect();
    await seed();
    const port = Number(process.env.PORT);
    app.listen(port, "127.0.0.1", async () => {
      const root = "http://127.0.0.1:" + port + "/api/";
      const health = await fetch(root + "health");
      console.log(root + "health", await health.json());
    });
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
});
