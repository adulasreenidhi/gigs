import { existsSync } from "node:fs";
if (existsSync(".env")) process.loadEnvFile(".env");
const { connect } = await import("./db.js");
const { app } = await import("./api.js");
try {
  await connect();
  const port = Number(process.env.PORT || 5000);
  app.listen(port, "0.0.0.0", () =>
    console.log("st. Gigs listening on 0.0.0.0:" + port),
  );
} catch (error) {
  console.error(
    "Startup failed",
    error.name,
    "Check MONGODB_URI and run npm run db for local MongoDB.",
  );
  process.exit(1);
}
