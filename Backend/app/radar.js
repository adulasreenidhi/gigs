import { z } from "zod";
import { Gig, Need, Attempt } from "./db.js";
import { role, str } from "./auth.js";
import { ranked, withEvidence } from "./matching.js";
import { termsFields, termsOf } from "./delivery.js";
import { page } from "./discovery.js";
import { track } from "./assess.js";
import { position, point } from "./nearby.js";

const student = role("student"),
  recruiter = role("recruiter");
const area = str(80).toLowerCase();
const skill = str(45)
  .toLowerCase()
  .transform((s) => track(s)?.skill)
  .pipe(z.string());
const terms = z.object({
  ...termsFields,
  deliverable: str(200),
  rupees: z.int().min(1).max(100000),
  minutes: z.int().min(5).max(1440),
});
const canonical = (u) => [
  ...new Set(u.skills.map((s) => track(s)?.skill).filter(Boolean)),
];
const pending = { stage: "pitched", payment: "unfunded" };
const draft = (user, company, data) =>
  "Hi " +
  company +
  ", I’m " +
  user.name +
  ". Would " +
  data.deliverable +
  " be useful to your customers? I can offer this for ₹" +
  data.rupees +
  ". Could we confirm the scope and timeline before I start?";

export function radar(api, demo, limit) {
  api.put("/radar/needs", recruiter, async (req, res) => {
    const data = z
      .object({
        area,
        skill,
        observation: str(500),
        active: z.boolean(),
        location: position.nullish(),
      })
      .parse(req.body);
    const { location, ...details } = data;
    const need = await Need.findOneAndUpdate(
      { owner: req.user.id, skill: data.skill },
      {
        $set: {
          ...details,
          company: req.user.name,
          ...(location ? { location: point(location) } : {}),
        },
        ...(location === null ? { $unset: { location: 1 } } : {}),
      },
      { returnDocument: "after", upsert: true },
    );
    res.json(need);
  });
  api.get("/radar", async (req, res) => {
    const u = req.user;
    const filter =
      u.role === "student"
        ? { active: true, skill: { $in: canonical(u) } }
        : { owner: u.id };
    if (req.query.area) filter.area = area.parse(req.query.area);
    const needs = await Need.find(filter)
      .select(u.role === "student" ? "-owner -__v -location" : "-owner -__v")
      .sort({ updatedAt: -1, _id: -1 })
      .skip((page(req) - 1) * 12)
      .limit(12)
      .lean();
    const sent =
      u.role === "student"
        ? await Gig.find({
            proposer: u.id,
            need: { $in: needs.map((n) => String(n._id)) },
          })
            .select("need stage")
            .lean()
        : [];
    res.json(
      needs.map((n) => ({
        ...n,
        suggestedOffer: track(n.skill).offer,
        pitch: sent.find((p) => p.need === String(n._id)),
      })),
    );
  });
  api.post("/radar/draft", student, (req, res) => {
    const data = terms.extend({ company: str(100) }).parse(req.body);
    res.json({ message: draft(req.user, data.company, data), sent: false });
  });
  api.post(
    "/radar/:id/pitch",
    student,
    limit(5, { keyGenerator: (req) => req.user.id }),
    async (req, res) => {
      const data = terms
        .extend({
          message: str(800),
          criteria: z.array(str(200)).min(1).max(5),
        })
        .parse(req.body);
      const n = await Need.findOne({
        _id: req.params.id,
        active: true,
        skill: { $in: canonical(req.user) },
      });
      if (!n) return res.sendStatus(404);
      const at = new Date();
      const g = await Gig.create({
        ...termsOf(data),
        need: n.id,
        owner: n.owner,
        company: n.company,
        proposer: req.user.id,
        title: data.deliverable,
        brief: n.observation,
        criteria: data.criteria,
        skills: [n.skill],
        minutes: data.minutes,
        rupees: data.rupees,
        mode: "pitch",
        ...pending,
        applications: [{ student: req.user.id, note: data.message, at }],
        history: [{ stage: "pitched", at }],
        alerts: [{ recipient: "owner", kind: "pitched", at }],
      });
      res.status(201).json({ id: g.id, stage: g.stage, payment: g.payment });
    },
  );
  for (const action of ["accept", "decline", "withdraw"]) {
    const accept = action === "accept",
      withdraw = action === "withdraw";
    api.post(
      "/pitches/:id/" + action,
      ...(withdraw ? [student] : accept ? [recruiter, demo] : [recruiter]),
      async (req, res) => {
        const filter = {
          _id: req.params.id,
          mode: "pitch",
          ...pending,
          [withdraw ? "proposer" : "owner"]: req.user.id,
        };
        const g = await Gig.findOne(filter);
        if (!g) return res.sendStatus(409);
        const stage = accept ? "assigned" : withdraw ? "withdrawn" : "declined";
        const result = await Gig.findOneAndUpdate(
          filter,
          {
            $set: {
              stage,
              ...(accept ? { worker: g.proposer, payment: "demo_funded" } : {}),
            },
            $push: {
              history: { stage, at: new Date() },
              alerts: {
                recipient: withdraw ? "owner" : g.proposer,
                kind: stage,
                at: new Date(),
              },
            },
          },
          { returnDocument: "after" },
        );
        if (!result) return res.sendStatus(409);
        res.json({ id: result.id, stage, payment: result.payment });
      },
    );
  }
  api.get("/me/actions", async (req, res) => {
    const u = req.user,
      isStudent = u.role === "student";
    const filter = isStudent
      ? {
          $or: [
            {
              worker: u.id,
              stage: { $in: ["assigned", "revision", "disputed"] },
            },
            { invitee: u.id, stage: "invited" },
          ],
        }
      : {
          owner: u.id,
          $or: [
            { stage: { $in: ["pitched", "submitted", "disputed"] } },
            { stage: "approved", payment: "demo_pending" },
            { stage: "open", "applications.0": { $exists: true } },
          ],
        };
    const since = new Date(Date.now() - 7 * 86400000);
    const [recentMatches, work, practice, leads] = await Promise.all([
      isStudent
        ? withEvidence(u).then((p) =>
            ranked(p, { matched: true, since, size: 3 }),
          )
        : [],
      Gig.find(filter)
        .sort({ updatedAt: -1 })
        .select("title stage updatedAt agreement.acceptedAt")
        .limit(10)
        .lean(),
      isStudent
        ? Attempt.find({ student: u.id, revision: { $exists: false } })
            .select("skill change updatedAt")
            .lean()
        : [],
      isStudent
        ? Need.aggregate([
            { $match: { active: true, skill: { $in: canonical(u) } } },
            { $sort: { updatedAt: -1 } },
            {
              $lookup: {
                from: Gig.collection.name,
                let: { key: { $toString: "$_id" } },
                pipeline: [
                  {
                    $match: {
                      proposer: u.id,
                      $expr: { $eq: ["$need", "$$key"] },
                    },
                  },
                  { $project: { _id: 1 } },
                ],
                as: "sent",
              },
            },
            { $match: { "sent.0": { $exists: false } } },
            { $limit: 3 },
            { $project: { company: 1, skill: 1 } },
          ])
        : [],
    ]);
    const action = {
      invited: "review_invitation",
      assigned: "submit",
      disputed: "review_dispute",
      revision: "revise",
      pitched: "review_pitch",
      submitted: "review_submission",
      approved: "settle_demo",
      open: "review_applicants",
    };
    res.json({
      work: work.map((w) => ({
        ...w,
        action:
          ["assigned", "revision"].includes(w.stage) && !w.agreement?.acceptedAt
            ? "accept_terms"
            : action[w.stage],
      })),
      practice: practice.map((p) => ({
        ...p,
        action: p.change ? "revision" : "original",
      })),
      leads,
      recentMatches,
    });
  });
}
