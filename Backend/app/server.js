import { connect } from "./db.js";
import { app } from "./api.js";
try {
  await connect();
  const port = Number(process.env.PORT || 5000);
  const host = process.env.HOST || "127.0.0.1";
  app.listen(port, host, () =>
    console.log("st. Gigs listening on http://" + host + ":" + port),
  );
} catch (error) {
  console.error(
    "Startup failed",
    error.name,
    "Check MONGODB_URI and run npm run db for local MongoDB.",
  );
  process.exit(1);
}
