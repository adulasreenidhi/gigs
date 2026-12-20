import { z } from "zod";
import { Gig, User, Evaluation, Template } from "./db.js";
import { templates } from "./assess.js";
import { role, str } from "./auth.js";
import { page } from "./discovery.js";
import { demand } from "./learning.js";
import { grade } from "./evaluations.js";

const reason = str(900).min(5);
const log = (req, action) => ({
  actor: req.user.id,
  action,
  at: new Date(),
  reason: reason.parse(req.body?.reason),
});
const limit = (req) => ({
  skip: (page(req) - 1) * 12,
  limit: 12,
  sort: { updatedAt: -1, _id: -1 },
});
async function decide(res, model, filter, update) {
  const result = await model.updateOne(filter, update);
  if (!result.modifiedCount)
    return res
      .status(409)
      .json({ error: "No eligible record. Refresh the queue." });
  res.json({ ok: true });
}
async function metrics() {
  const [users, stages, paid, skills, queue, repeat] = await Promise.all([
    User.aggregate([{ $group: { _id: "$role", count: { $sum: 1 } } }]),
    Gig.aggregate([{ $group: { _id: "$stage", count: { $sum: 1 } } }]),
    Gig.aggregate([
      { $match: { stage: "approved", payment: "demo_paid" } },
      { $set: { settled: { $ifNull: ["$receipt.at", "$updatedAt"] } } },
      {
        $setWindowFields: {
          partitionBy: "$worker",
          sortBy: { settled: 1 },
          output: {
            total: {
              $sum: "$rupees",
              window: { documents: ["unbounded", "current"] },
            },
          },
        },
      },
      {
        $group: {
          _id: "$worker",
          paid: { $sum: "$rupees" },
          first: {
            $min: { $cond: [{ $gte: ["$total", 500] }, "$settled", null] },
          },
        },
      },

      { $set: { student: { $toObjectId: "$_id" } } },
      {
        $lookup: {
          from: User.collection.name,
          localField: "student",
          foreignField: "_id",
          as: "account",
          pipeline: [{ $project: { createdAt: 1 } }],
        },
      },
      {
        $group: {
          _id: null,
          totalPaid: { $sum: "$paid" },
          earners: { $sum: 1 },
          first500: { $sum: { $cond: ["$first", 1, 0] } },
          avgHoursTo500: {
            $avg: {
              $divide: [
                { $subtract: ["$first", { $first: "$account.createdAt" }] },
                3600000,
              ],
            },
          },
        },
      },
      { $project: { _id: 0 } },
    ]),
    demand(),
    Evaluation.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    Gig.countDocuments({ origin: /^rehire:/, worker: { $exists: true } }),
  ]);
  const counts = (rows) =>
    Object.fromEntries(rows.map((r) => [r._id, r.count]));
  return {
    demo: true,
    users: counts(users),
    gigs: counts(stages),
    evaluations: counts(queue),
    rehires: repeat,
    earnings: paid[0] ?? {
      totalPaid: 0,
      earners: 0,
      first500: 0,
      avgHoursTo500: null,
    },
    skills: skills.slice(0, 15),
  };
}
export function admin(api) {
  api.post("/gigs/:id/report", role("student"), async (req, res) => {
    const data = {
      student: req.user.id,
      reason: reason.parse(req.body?.reason),
      at: new Date(),
    };
    await decide(
      res,
      Gig,
      {
        _id: req.params.id,
        stage: "open",
        "reports.student": { $ne: req.user.id },
        "reports.49": { $exists: false },
      },
      { $push: { reports: data } },
    );
  });
  api.use("/admin", role("admin"));
  api.get("/admin/templates", async (req, res) =>
    res.json([...(await templates()).values()].map(({ pattern, ...t }) => t)),
  );
  api.put("/admin/templates", async (req, res) => {
    const fields = z
      .object({
        skill: str(45).toLowerCase(),
        task: str(600),
        changes: z.array(str(500)).min(2).max(8),
        steps: z.array(str(250)).length(5),
        offer: str(200),
        minutes: z.int().min(10).max(10000),
      })
      .parse(req.body);
    await Template.updateOne(
      { skill: fields.skill },
      { $set: fields, $push: { audit: log(req, "template") } },
      { upsert: true },
    );
    res.json({ ok: true });
  });
  api.get("/admin/analytics", async (req, res) => res.json(await metrics()));
  api.get("/admin/users", async (req, res) => {
    const filter = { role: { $ne: "admin" } };
    if (req.query.pending === "true") filter["business.status"] = "pending";
    res.json(
      await User.find(
        filter,
        "name email role business suspended createdAt mobileMode studentUntil",
        limit(req),
      ).lean(),
    );
  });
  api.put("/admin/users/:id/status", async (req, res) => {
    const suspended = z.boolean().parse(req.body?.suspended);
    await decide(
      res,
      User,
      { _id: req.params.id, role: { $ne: "admin" } },
      {
        $set: { suspended },
        $push: { audit: log(req, suspended ? "suspend" : "restore") },
      },
    );
  });
  api.post("/admin/users/:id/verify", async (req, res) => {
    const status = z
      .enum(["verified", "rejected", "needs_info"])
      .parse(req.body?.status);
    await decide(
      res,
      User,
      {
        _id: req.params.id,
        role: "recruiter",
        "business.status": "pending",
        ...(status === "verified"
          ? {
              mobileMode: { $in: ["demo", "twilio"] },
              suspended: { $ne: true },
            }
          : {}),
      },
      {
        $set: { "business.status": status },
        $push: { audit: log(req, "business_" + status) },
      },
    );
  });
  api.get("/admin/gigs", async (req, res) => {
    const filter = { stage: { $in: ["open", "hidden"] } };
    if (req.query.reported === "true") filter["reports.0"] = { $exists: true };
    res.json(
      await Gig.find(
        filter,
        "company title brief criteria skills rupees stage reports",
        limit(req),
      ).lean(),
    );
  });
  api.put("/admin/gigs/:id/status", async (req, res) => {
    const hidden = z.boolean().parse(req.body?.hidden);
    await decide(
      res,
      Gig,
      { _id: req.params.id, stage: hidden ? "open" : "hidden" },
      {
        $set: { stage: hidden ? "hidden" : "open" },
        $push: {
          audit: log(req, hidden ? "hide" : "restore"),
          alerts: {
            recipient: "owner",
            kind: hidden ? "hidden" : "restored",
            at: new Date(),
          },
        },
      },
    );
  });
  api.get("/admin/evaluations", async (req, res) => {
    const status = z
      .enum(["pending", "appealed", "graded"])
      .default("pending")
      .parse(req.query.status);
    res.json(await Evaluation.find({ status }, null, limit(req)).lean());
  });
  api.post("/admin/evaluations/:id/grade", async (req, res) => {
    const e = await Evaluation.findOne({
      _id: req.params.id,
      status: { $in: ["pending", "appealed"] },
    }).lean();
    if (!e) return res.sendStatus(409);
    const { item, ...fields } = grade(e.kind, req.body, "human");
    await decide(
      res,
      Evaluation,
      { _id: e._id, status: e.status },
      {
        $set: fields,
        $push: {
          history: item,
          audit: log(req, e.status === "appealed" ? "appeal_review" : "grade"),
        },
      },
    );
  });
  api.get("/admin/disputes", async (req, res) =>
    res.json(
      await Gig.find(
        { stage: "disputed", escalated: true },
        "title agreement criteria history disputes payment rupees deliveryVersion",
        limit(req),
      ).lean(),
    ),
  );
  api.post("/admin/disputes/:id/resolve", async (req, res) => {
    const outcome = z
      .enum(["resume", "approve", "cancel"])
      .parse(req.body?.outcome);
    const g = await Gig.findOne({
      _id: req.params.id,
      stage: "disputed",
      escalated: true,
    }).lean();
    if (!g) return res.sendStatus(409);
    const d = g.disputes.at(-1);
    if (
      (outcome === "approve" && d.previous !== "submitted") ||
      (outcome === "cancel" && d.previous === "approved")
    )
      return res.sendStatus(409);
    const audit = log(req, "resolve_" + outcome);
    d.resolvedAt = audit.at;
    d.outcome = outcome;
    d.decision = audit.reason;
    const set = { stage: d.previous, disputes: g.disputes, escalated: false };
    if (outcome === "approve")
      Object.assign(set, { stage: "approved", payment: "demo_pending" });
    if (outcome === "cancel")
      Object.assign(set, { stage: "cancelled", payment: "demo_cancelled" });
    await decide(
      res,
      Gig,
      {
        _id: g._id,
        stage: "disputed",
        escalated: true,
        deliveryVersion: g.deliveryVersion,
      },
      {
        $set: set,
        $inc: { deliveryVersion: 1 },
        $push: {
          audit,
          history: {
            stage: outcome === "resume" ? "resumed" : set.stage,
            note: audit.reason,
            at: audit.at,
          },
          alerts: {
            $each: ["owner", g.worker].map((recipient) => ({
              recipient,
              kind: "dispute_resolved",
              at: audit.at,
            })),
          },
        },
      },
    );
  });
  api.get("/admin/audit", async (req, res) => {
    const project = (kind) => [
      { $unwind: "$audit" },
      {
        $project: {
          target: "$_id",
          kind: { $literal: kind },
          event: "$audit",
          _id: 0,
        },
      },
    ];
    res.json(
      await User.aggregate([
        ...project("user"),
        ...[
          [Gig, "gig"],
          [Evaluation, "evaluation"],
          [Template, "template"],
        ].map(([model, kind]) => ({
          $unionWith: { coll: model.collection.name, pipeline: project(kind) },
        })),
        { $sort: { "event.at": -1 } },
        { $skip: (page(req) - 1) * 20 },
        { $limit: 20 },
      ]),
    );
  });
}
