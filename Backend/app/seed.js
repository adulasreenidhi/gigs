import mongoose from "mongoose";
import { connect, Gig, User, Need, Service } from "./db.js";
import { hash } from "./auth.js";
export async function seed() {
  if (
    process.env.MONGODB_URI !== "mongodb://127.0.0.1:27027/st_gigs" ||
    process.env.DEMO_PAYMENTS !== "true" ||
    process.env.HOST !== "127.0.0.1"
  )
    throw Error("Seed only supports local loopback demo settings");
  const accounts = [
    ["Priya", "student"],
    ["Campus Cafe", "recruiter"],
  ];
  const ids = [];
  for (const [name, role] of accounts) {
    const email = role + "@example.test";
    const u = await User.findOneAndUpdate(
      { email },
      {
        $setOnInsert: {
          name,
          email,
          role,
          hash: await hash("LocalDemo500!"),
          skills: role === "student" ? ["canva", "writing"] : [],
        },
      },
      { upsert: true, returnDocument: "after" },
    );
    ids.push(u.id);
  }
  await Need.updateOne(
    { owner: ids[1], skill: "web design" },
    {
      $setOnInsert: {
        company: "Campus Cafe",
        area: "campus",
        location: { type: "Point", coordinates: [78.4867, 17.385] },
        active: true,
        observation:
          "Our menu only lives on Instagram. Customers need a mobile page with hours and directions.",
      },
    },
    { upsert: true },
  );
  await Need.updateOne(
    { owner: ids[1], skill: "canva" },
    {
      $setOnInsert: {
        company: "Campus Cafe",
        area: "campus",
        active: true,
        location: { type: "Point", coordinates: [78.4867, 17.385] },
        observation:
          "We need a small counter poster for a student lunch offer.",
      },
    },
    { upsert: true },
  );
  await Service.updateOne(
    { seller: ids[0], title: "Design a campus poster" },
    {
      $setOnInsert: {
        active: true,
        skills: ["canva"],
        rupees: 250,
        minutes: 40,
        deliveryHours: 48,
        revisionLimit: 2,
        brief: "One square event poster in your brand colours.",
        criteria: ["1080 by 1080 PNG", "Editable Canva link"],
      },
    },
    { upsert: true },
  );
  const tasks = [
    [
      "Design a digital café menu",
      "web design",
      800,
      100,
      "apply",
      "Design a mobile page using the provided photos and prices.",
      ["Include opening hours and directions", "Share a phone-sized preview"],
    ],
    [
      "Build a menu filter",
      "react",
      1200,
      160,
      "apply",
      "Filter sample items by category and dietary preference.",
      ["Clear filters control", "Explain empty results"],
    ],
    [
      "Prepare a festive drink card",
      "canva",
      350,
      65,
      "apply",
      "Design a square card for a fictional winter special.",
      ["Use the supplied colours", "Provide editable file"],
    ],
    [
      "Create a loyalty stamp card",
      "canva",
      300,
      75,
      "apply",
      "Create a print-ready card with eight stamp spaces.",
      ["Eight spaces", "Include expiry date"],
    ],
    [
      "Edit a recipe demonstration",
      "video editing",
      650,
      100,
      "apply",
      "Cut supplied footage into a vertical recipe walkthrough.",
      ["Include ingredient labels", "Under 45 seconds"],
    ],
    [
      "Summarise sample sales",
      "excel",
      450,
      60,
      "apply",
      "Group a mock dataset by weekday.",
      ["Totals by day", "One comparison chart"],
    ],
    [
      "Write a café FAQ",
      "writing",
      350,
      75,
      "apply",
      "Answer customer questions using the supplied fact sheet.",
      ["Five answers", "Plain language"],
    ],
    [
      "Design a chai poster",
      "canva",
      200,
      35,
      "instant",
      "Create a square poster for ₹30 masala chai.",
      ["1080 by 1080 pixels", "Include Campus Cafe and the price"],
    ],
    [
      "Write launch captions",
      "writing",
      300,
      45,
      "apply",
      "Announce our Friday 4 PM launch at Gate 2.",
      ["Three original captions under 40 words", "Include location and time"],
    ],
    [
      "Edit a launch reel",
      "video editing",
      500,
      90,
      "apply",
      "Turn cafe clips into a vertical launch reel.",
      ["15 seconds", "Include captions"],
    ],
    [
      "Clean a menu sheet",
      "excel",
      250,
      30,
      "instant",
      "Organise a sample digital menu.",
      ["Remove duplicate items", "Sort by category"],
    ],
  ];
  for (const [title, skill, rupees, minutes, mode, brief, criteria] of tasks) {
    const owner = ids[1];
    await Gig.updateOne(
      { owner, title },
      {
        $setOnInsert: {
          owner,
          title,
          beginner: !["video editing", "react"].includes(skill),
          device: ["excel", "react", "web design"].includes(skill)
            ? "computer"
            : "any",
          skills: [skill],
          company: "Campus Cafe",
          rupees,
          minutes,
          mode,
          brief,
          criteria,
          stage: "open",
          payment: "demo_funded",
        },
      },
      { upsert: true },
    );
  }
  console.log("Local demo accounts and sample gigs ready.");
}
if (import.meta.main) {
  try {
    await connect();
    await seed();
  } finally {
    await mongoose.disconnect();
  }
}
