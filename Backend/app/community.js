import { z } from "zod";
import { Gig, Plan } from "./db.js";
import { str } from "./auth.js";
import { page } from "./discovery.js";

function inbox(user) {
  return user.role === "student"
    ? {
        $or: [
          { "alerts.recipient": user.id },
          { invitee: user.id, "alerts.recipient": "invitee" },
        ],
      }
    : { owner: user.id, "alerts.recipient": "owner" };
}
export function community(api) {
  api.get("/notifications", async (req, res) => {
    const who =
      req.user.role === "student" ? [req.user.id, "invitee"] : ["owner"];
    const [result] = await Gig.aggregate([
      { $match: inbox(req.user) },
      { $unwind: "$alerts" },
      { $match: { "alerts.recipient": { $in: who } } },
      {
        $project: {
          _id: "$alerts._id",
          gigId: "$_id",
          kind: "$alerts.kind",
          at: "$alerts.at",
          readAt: "$alerts.readAt",
          title: 1,
        },
      },
      {
        $facet: {
          items: [
            { $sort: { at: -1, _id: -1 } },
            { $skip: (page(req) - 1) * 20 },
            { $limit: 20 },
          ],
          unread: [{ $match: { readAt: { $exists: false } } }, { $count: "n" }],
        },
      },
    ]);
    res.json({ items: result.items, unread: result.unread[0]?.n ?? 0 });
  });
  api.put("/notifications/:id/read", async (req, res) => {
    const recipient =
      req.user.role === "student" ? { $in: [req.user.id, "invitee"] } : "owner";
    const result = await Gig.updateOne(
      {
        ...inbox(req.user),
        alerts: { $elemMatch: { _id: req.params.id, recipient } },
      },
      { $set: { "alerts.$[alert].readAt": new Date() } },
      { arrayFilters: [{ "alert._id": req.params.id }], timestamps: false },
    );
    if (!result.matchedCount) return res.sendStatus(404);
    res.json({ read: true });
  });
  async function board(req, res, next) {
    const gigs = await Gig.find({ teamId: req.params.id })
      .select("title stage worker owner")
      .lean();
    const involved = gigs.some(
      (g) =>
        g.owner === req.user.id ||
        (g.worker === req.user.id && g.stage !== "cancelled"),
    );
    if (!involved) return res.sendStatus(404);
    req.team = gigs;
    next();
  }
  api.get("/teams/:id", board, async (req, res) => {
    const plan = await Plan.findById(req.params.id).select("teamNotes").lean();
    const tasks = req.team.map((g) => ({
      id: g._id,
      title: g.title,
      mine: g.worker === req.user.id,
      status:
        g.stage === "approved"
          ? "completed"
          : g.stage === "open"
            ? "open"
            : g.stage === "cancelled"
              ? "cancelled"
              : "in_progress",
    }));
    res.json({ tasks, notes: plan.teamNotes ?? [] });
  });
  api.post("/teams/:id/notes", board, async (req, res) => {
    const note = z.object({ task: str(24), text: str(500) }).parse(req.body);
    if (!req.team.some((g) => String(g._id) === note.task))
      return res.sendStatus(400);
    const update = await Plan.updateOne(
      { _id: req.params.id },
      {
        $push: {
          teamNotes: {
            $each: [{ ...note, name: req.user.name, at: new Date() }],
            $slice: -100,
          },
        },
      },
    );
    if (!update.matchedCount) return res.sendStatus(404);
    res.status(201).json({ ok: true });
  });
}
