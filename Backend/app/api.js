import { verification } from "./verification.js";
import { badge } from "./mobile.js";
import express from "express";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import mongoose from "mongoose";
import { Gig, User } from "./db.js";
import {
  register,
  login,
  authenticate,
  role,
  update,
  str,
  skills,
} from "./auth.js";
import { delivery, termsFields, termsOf } from "./delivery.js";
import { earnings } from "./payments.js";
import { discover, page, coach } from "./discovery.js";
import { match, evidenceFor, compare, withEvidence } from "./matching.js";
import { assess } from "./assess.js";
import { radar } from "./radar.js";
import { plans } from "./plans.js";
import { nearby } from "./nearby.js";
import { market } from "./market.js";
import { growth } from "./growth.js";
import { community } from "./community.js";
import { admin } from "./admin.js";
import { hiring, recommendations, candidate } from "./hiring.js";
import { cards } from "./ratings.js";
import { learning } from "./learning.js";
import { evaluations } from "./evaluations.js";

export const app = express();
if (process.env.RENDER === "true") app.set("trust proxy", 1);
const origins = new Set([
  "http://localhost:5173",
  ...(process.env.CLIENT_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
]);
for (const o of origins)
  if (!/^https?:/.test(o) || new URL(o).origin !== o)
    throw Error("Invalid CLIENT_ORIGINS entry");
const limit = (n, options = {}) =>
  rateLimit({
    windowMs: 60000,
    limit: n,
    standardHeaders: true,
    legacyHeaders: false,
    ...options,
  });
app.use(
  helmet(),
  cors({
    origin: [...origins],
    allowedHeaders: ["Content-Type", "Authorization", "X-Card-Consent"],
    maxAge: 600,
  }),
  compression(),
  express.json({ limit: "32kb" }),
);
app.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
app.get("/health", (_req, res) => res.status(200).json({ ok: true }));
app.get("/api/health", (req, res) => {
  const ok = mongoose.connection.readyState === 1;
  res.status(ok ? 200 : 503).json({
    ok,
    demo: true,
    assessmentAIConfigured:
      process.env.AI_ASSESSMENT_ENABLED === "true" &&
      Boolean(process.env.OPENAI_API_KEY && process.env.OPENAI_MODEL),
    placesConfigured: Boolean(process.env.GOOGLE_PLACES_API_KEY),
    aiConfigured: Boolean(
      process.env.OPENAI_API_KEY && process.env.OPENAI_MODEL,
    ),
  });
});
const api = express.Router();
app.use("/api", api);
api.post("/auth/register", limit(12), register);
api.post("/auth/login", limit(20), login);
api.use(limit(180, { skipSuccessfulRequests: true }));
api.use(authenticate, limit(180, { keyGenerator: (req) => req.user.id }));
const student = role("student"),
  recruiter = role("recruiter");
api.get("/me", (req, res) => res.json(req.user));
api.put("/me/profile", student, update);
api.get("/earnings", student, earnings);
api.get("/gigs", student, discover);
const id = z.string().regex(/^[a-f0-9]{24}$/);
api.param("id", (req, res, next) => {
  id.parse(req.params.id);
  next();
});
admin(api);
verification(api, limit);
api.use((req, res, next) =>
  req.user.role === "admin" ? res.sendStatus(403) : next(),
);
// Keep onboarding, browsing, reporting and existing obligations available.
const requireIdentity = (req, res, next) => {
  if (process.env.MOBILE_PROVIDER === "twilio" && !badge(req.user).verified)
    return res.status(403).json({
      error: "Complete mobile and account review first",
      code: "VERIFICATION_REQUIRED",
    });
  next();
};
api.post(
  [
    "/gigs",
    "/gigs/:id/apply",
    "/gigs/:id/claim",
    "/gigs/:id/select",
    "/gigs/:id/invite",
    "/gigs/:id/rehire",
    "/gigs/:id/trial",
    "/services",
    "/services/:id/book",
    "/invitations/:id/accept",
    "/talent/:id/invite",
    "/plans/:id/publish",
    "/radar/:id/pitch",
    "/pitches/:id/accept",
  ],
  requireIdentity,
);
api.put(["/radar/needs", "/services/:id"], requireIdentity);
assess(api);
learning(api);
evaluations(api, limit);
radar(api, demo, limit);
api.post("/gigs/:id/coach", student, limit(6), coach);
const posting = z.object({
  beginner: z.boolean().default(false),
  device: z.enum(["any", "computer"]).default("any"),
  ...termsFields,
  title: str(120),
  brief: str(1800),
  criteria: z.array(str(250)).min(1).max(8),
  skills,
  minutes: z.int().min(5).max(1440),
  rupees: z.int().min(1).max(100000),
  mode: z.enum(["instant", "apply"]),
});
plans(api, demo, limit, posting);
market(api, posting, demo, limit);
hiring(api, posting, demo, limit);
growth(api);
community(api);
nearby(api, limit);
function demo(req, res, next) {
  if (process.env.DEMO_PAYMENTS !== "true")
    return res
      .status(503)
      .json({ error: "Demo payments disabled. No live payment provider." });
  next();
}
api.post("/gigs", recruiter, demo, async (req, res) => {
  const gig = await Gig.create({
    ...posting.parse(req.body),
    owner: req.user.id,
    company: req.user.name,
  });
  res.status(201).json({
    ...gig.toObject(),
    recommendations: await recommendations(gig.toObject()),
  });
});
function view(g, user) {
  const {
    applications,
    worker,
    owner,
    history,
    agreement,
    checked,
    disputes,
    reviews,
    receipt,
    deliveryVersion,
    alerts,
    outreach,
    audit,
    reports,
    ...details
  } = g;
  Object.assign(details, termsOf(g));
  if (worker === user.id || owner === user.id)
    Object.assign(details, {
      requiresAcceptance: Boolean(
        worker && !agreement && ["assigned", "revision"].includes(g.stage),
      ),
      dueAt: agreement?.dueAt,
    });
  if (user.id === owner)
    return { ...details, history, worker, count: applications.length };
  const mine = applications.find((a) => a.student === user.id);
  const selected = worker === user.id;
  return {
    ...details,
    match: match(user, g),
    appliedAt: mine?.at,
    status:
      selected || g.mode === "pitch"
        ? g.stage
        : mine
          ? worker
            ? "not_selected"
            : "applied"
          : g.stage,
    history: selected || (mine && g.mode === "pitch") ? history : [],
    pitchMessage: g.mode === "pitch" ? mine?.note : undefined,
  };
}
api.get("/work", async (req, res) => {
  const u = req.user;
  const filter =
    u.role === "student"
      ? { $or: [{ "applications.student": u.id }, { invitee: u.id }] }
      : { owner: u.id };
  const results = await Gig.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .skip((page(req) - 1) * 12)
    .limit(12)
    .lean();
  const viewer = u.role === "student" ? await withEvidence(u) : u;
  res.json(results.map((g) => view(g, viewer)));
});
api.get("/gigs/:id", async (req, res) => {
  const g = await Gig.findById(req.params.id).lean();
  if (
    !g ||
    (req.user.role === "recruiter"
      ? g.owner !== req.user.id
      : g.stage !== "open" &&
        g.invitee !== req.user.id &&
        !g.applications.some((a) => a.student === req.user.id))
  )
    return res.sendStatus(404);
  res.json(
    view(
      g,
      req.user.role === "student" ? await withEvidence(req.user) : req.user,
    ),
  );
});
api.get("/gigs/:id/applicants", recruiter, async (req, res) => {
  const g = await Gig.findOne({
    _id: req.params.id,
    owner: req.user.id,
  }).lean();
  if (!g) return res.sendStatus(404);
  const offset = (page(req) - 1) * 12;
  const people = await User.find({
    _id: { $in: g.applications.map((a) => a.student) },
  })
    .select("name skills minutes portfolio role mobileMode studentUntil")
    .lean();
  const proof = await evidenceFor(people);
  const profiles = await cards(people);
  const result = people
    .map((person, i) => {
      const id = String(person._id);
      return {
        ...g.applications.find((a) => a.student === id),
        person,
        recommendation: candidate(person, profiles[i], g),
        match: match({ ...person, evidence: proof.get(id) }, g),
      };
    })
    .sort((a, b) => compare(a, b) || a.at - b.at);
  res.json(result.slice(offset, offset + 12));
});
async function change(res, filter, update) {
  const result = await Gig.updateOne(filter, update);
  if (!result.modifiedCount)
    return res.status(409).json({
      error:
        "Unavailable, already processed or not permitted. Refresh your work.",
    });
  res.json({ ok: true });
}
api.post("/gigs/:id/apply", student, async (req, res) => {
  const { note } = z
    .object({ note: str(600).optional() })
    .parse(req.body ?? {});
  await change(
    res,
    {
      _id: req.params.id,
      mode: "apply",
      ...(req.user.device === "phone" ? { device: { $ne: "computer" } } : {}),
      stage: "open",
      owner: { $ne: req.user.id },
      "applications.student": { $ne: req.user.id },
      "applications.49": { $exists: false },
    },
    {
      $push: {
        applications: { student: req.user.id, note, at: new Date() },
        alerts: { recipient: "owner", kind: "application", at: new Date() },
      },
    },
  );
});
api.post("/gigs/:id/claim", student, async (req, res) => {
  const u = req.user,
    at = new Date();
  await change(
    res,
    {
      _id: req.params.id,
      mode: "instant",
      ...(u.device === "phone" ? { device: { $ne: "computer" } } : {}),
      stage: "open",
      payment: "demo_funded",
      skills: { $not: { $elemMatch: { $nin: u.skills } } },
      minutes: { $lte: u.minutes },
    },
    {
      $set: { worker: u.id, stage: "assigned" },
      $push: {
        applications: { student: u.id, at },
        alerts: { recipient: "owner", kind: "claimed", at },
        history: { stage: "assigned", at },
      },
    },
  );
});
api.post("/gigs/:id/select", recruiter, async (req, res) => {
  const { studentId } = z.object({ studentId: id }).parse(req.body);
  const listing = await Gig.findOne({
    _id: req.params.id,
    owner: req.user.id,
    stage: "open",
    mode: "apply",
  })
    .select("applications.student")
    .lean();
  if (!listing) return res.sendStatus(409);
  const at = new Date();
  const decisions = listing.applications.map(({ student }) => ({
    recipient: student,
    kind: student === studentId ? "selected" : "not_selected",
    at,
  }));
  await change(
    res,
    {
      _id: req.params.id,
      mode: "apply",
      owner: req.user.id,
      stage: "open",
      payment: "demo_funded",
      "applications.student": studentId,
      applications: { $size: decisions.length },
    },
    {
      $set: { worker: studentId, stage: "assigned" },
      $push: {
        history: { stage: "assigned", at },
        alerts: { $each: decisions },
      },
    },
  );
});
delivery(api, demo);
if (process.env.SERVE_FRONTEND === "true") {
  const dir = fileURLToPath(new URL("../../Frontend/dist/", import.meta.url));
  const index = dir + "index.html";
  if (!existsSync(index)) throw Error("Build Frontend before starting Express");
  app.use(express.static(dir, { index: false }));
  app.get(/^\/(?!api(?:\/|$)|assets\/).*/, (req, res, next) => {
    if (req.accepts("html")) return res.sendFile(index);
    next();
  });
}
app.use((req, res) => res.status(404).json({ error: "Route not found" }));
app.use((err, req, res, next) => {
  if (err instanceof z.ZodError)
    return res.status(400).json({
      error: "Invalid input",
      fields: err.issues.map((i) => i.path.join(".")),
    });
  if (err.code === 11000)
    return res.status(409).json({
      error: err.keyPattern?.email
        ? "Account already exists"
        : "Record already exists",
    });
  if (err.status === 400 || err.status === 413)
    return res.status(err.status).json({ error: "Invalid request body" });
  console.error(err.name, err.code);
  res.status(500).json({ error: "Request failed" });
});
