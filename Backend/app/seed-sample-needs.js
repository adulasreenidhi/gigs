import mongoose from "mongoose";
import { connect, Need, User } from "./db.js";

const [email, ...flags] = process.argv.slice(2);
if (!flags.includes("--confirm"))
  throw Error("Pass --confirm to seed sample nearby requests.");
if (!email || email.startsWith("--"))
  throw Error("Pass the email of an existing recruiter account.");
if (!process.env.MONGODB_URI)
  throw Error("Set MONGODB_URI to the target database before seeding.");

const samples = [
  {
    skill: "canva",
    observation: "Fictional demo request: create a small counter poster.",
  },
  {
    skill: "web design",
    observation:
      "Fictional demo request: create a mobile page with opening hours and directions.",
  },
  {
    skill: "writing",
    observation:
      "Fictional demo request: write three short captions for a campus cafe.",
  },
];

try {
  await connect();
  const recruiter = await User.findOne({
    email: email.toLowerCase(),
    role: "recruiter",
  })
    .select("_id")
    .lean();
  if (!recruiter)
    throw Error("No recruiter account found for the supplied email.");

  let inserted = 0;
  for (const sample of samples) {
    const result = await Need.updateOne(
      { owner: String(recruiter._id), skill: sample.skill },
      {
        $setOnInsert: {
          ...sample,
          company: "Demo Campus Cafe",
          area: "campus",
          active: true,
          location: {
            type: "Point",
            coordinates: [78.4867, 17.385],
          },
        },
      },
      { upsert: true },
    );
    inserted += result.upsertedCount;
  }
  console.log(
    `Sample nearby requests ready: ${inserted} inserted, ${samples.length - inserted} already existed.`,
  );
} finally {
  await mongoose.disconnect();
}
