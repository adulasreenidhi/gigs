import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { z } from "zod";
import { connect, User } from "./db.js";
import { hash } from "./auth.js";

// Local operator command. Never promote an account created via public registration.
const email = z.email().toLowerCase().parse(process.argv[2]);
try {
  await connect();
  const password = randomBytes(24).toString("base64url");
  await User.create({
    email,
    role: "admin",
    name: "Administrator",
    hash: await hash(password),
    audit: [
      {
        action: "provision",
        reason: "Local operator command",
        actor: "operator",
        at: new Date(),
      },
    ],
  });
  console.log("Save the admin password securely. It is shown once:", password);
} catch (e) {
  console.error(
    e.code === 11000
      ? "Account already exists. Use a new address."
      : "Provisioning failed. Check MongoDB.",
  );
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
