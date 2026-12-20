import { z } from "zod";
import { Gig, User, Template } from "./db.js";
import { role, str } from "./auth.js";
import { track } from "./assess.js";

const lessons = new Map([
  [
    "canva",
    [
      180,
      "Practice alignment, contrast and typography",
      "Create a square poster for a fictional event",
    ],
  ],
  [
    "writing",
    [
      180,
      "Identify audience, tone and call to action",
      "Write three captions for the same product",
    ],
  ],
  [
    "video editing",
    [
      420,
      "Practice trimming and caption timing",
      "Edit a silent-friendly 15-second reel",
    ],
  ],
  [
    "excel",
    [
      300,
      "Practice filters, formulas and cell references",
      "Clean a list and build an inventory summary",
    ],
  ],
  [
    "web design",
    [
      600,
      "Practice responsive layouts and accessible navigation",
      "Design a mobile menu with hours and directions",
    ],
  ],
  [
    "react",
    [
      900,
      "Practice components, state and event handlers",
      "Build a searchable menu with an empty state",
    ],
  ],
]);
function curriculum(skill) {
  const t = track(skill);
  const [minutes, first, practice] = lessons.get(skill) ??
    lessons.get(t?.skill) ?? [
      null,
      "Study a beginner tutorial for " + skill,
      "Recreate an introductory example using your own material",
    ];
  return {
    introMinutes: minutes,
    challenge: t?.skill ?? null,
    steps: [
      first,
      practice,
      "Save a sample and explain your decisions",
      t
        ? "Attempt the " + t.skill + " challenge"
        : "Request feedback on your sample",
      "Review open " + skill + " briefs and check all requirements",
    ],
  };
}
export async function demand(user = {}) {
  const filter = {
    stage: "open",
    payment: "demo_funded",
    mode: { $in: ["instant", "apply"] },
    "applications.49": { $exists: false },
  };
  if (user.device === "phone") filter.device = { $ne: "computer" };
  const [custom, groups, supply] = await Promise.all([
    Template.find().select("skill steps minutes").lean(),
    Gig.aggregate([
      { $match: filter },
      { $unwind: "$skills" },
      { $sort: { rupees: 1 } },
      {
        $group: {
          _id: "$skills",
          offers: { $push: "$rupees" },
          beginner: { $sum: { $cond: ["$beginner", 1, 0] } },
          last7: {
            $sum: {
              $cond: [
                { $gte: ["$createdAt", new Date(Date.now() - 7 * 86400000)] },
                1,
                0,
              ],
            },
          },
          last30: {
            $sum: {
              $cond: [
                { $gte: ["$createdAt", new Date(Date.now() - 30 * 86400000)] },
                1,
                0,
              ],
            },
          },
        },
      },
      {
        $project: {
          active: { $size: "$offers" },
          last7: 1,
          last30: 1,
          beginner: 1,
          median: {
            $avg: [
              {
                $arrayElemAt: [
                  "$offers",
                  { $floor: { $divide: [{ $size: "$offers" }, 2] } },
                ],
              },
              {
                $arrayElemAt: [
                  "$offers",
                  {
                    $floor: {
                      $divide: [{ $subtract: [{ $size: "$offers" }, 1] }, 2],
                    },
                  },
                ],
              },
            ],
          },
        },
      },
    ]),
    User.aggregate([
      { $match: { role: "student", suspended: { $ne: true } } },
      { $unwind: "$skills" },
      { $group: { _id: "$skills", n: { $sum: 1 } } },
    ]),
  ]);
  const students = new Map(supply.map((s) => [s._id, s.n]));
  const max = groups.reduce((m, g) => Math.max(m, g.active), 1),
    pay = groups.reduce((m, g) => Math.max(m, g.median), 1);
  return groups
    .map(({ _id: skill, ...g }) => {
      const t = custom.find((t) => t.skill === skill);
      const plan = t
          ? { challenge: t.skill, steps: t.steps, introMinutes: t.minutes }
          : curriculum(skill),
        declared = students.get(skill) ?? 0;
      const factors = {
        demand: (30 * g.active) / max,
        beginner: (20 * g.beginner) / g.active,
        scarcity: (15 * g.active) / (g.active + declared),
        accessibility: plan.introMinutes
          ? 15 * Math.min(1, 180 / plan.introMinutes)
          : 0,
        payout: (10 * g.median) / pay,
        interest: user.interests?.includes(skill) ? 10 : 0,
      };
      return {
        skill,
        ...g,
        declared,
        known: user.skills?.includes(skill) ?? false,
        score: Math.round(Object.values(factors).reduce((a, b) => a + b, 0)),
        factors,
        plan,
        estimatedSessions: plan.introMinutes
          ? Math.ceil(plan.introMinutes / (user.minutes || 60))
          : null,
      };
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.active - a.active ||
        a.skill.localeCompare(b.skill),
    );
}
export function learning(api) {
  const student = role("student");
  api.get("/skills/demand", student, async (req, res) => {
    const rows = await demand(req.user);
    res.json({
      source: "open_demo_gigs",
      recommendations: rows.filter((r) => !r.known).slice(0, 5),
      market: rows.slice(0, 50),
      current: req.user.learning?.skill ? req.user.learning : null,
    });
  });
  api.put("/me/learning", student, async (req, res) => {
    const { skill, done } = z
      .object({
        skill: str(45).toLowerCase(),
        done: z.array(z.int().min(0).max(4)).max(5).optional(),
      })
      .parse(req.body);
    if (done) {
      const u = await User.findOneAndUpdate(
        { _id: req.user.id, "learning.skill": skill },
        { $set: { "learning.done": [...new Set(done)] } },
        { returnDocument: "after" },
      );
      if (!u) return res.sendStatus(409);
      return res.json(u.learning);
    }
    const row = (await demand(req.user)).find((r) => r.skill === skill);
    if (!row) return res.status(409).json({ error: "No matching open demand" });
    if (req.user.learning?.skill !== skill) {
      req.user.learning = { skill, steps: row.plan.steps, done: [] };
      await req.user.save();
    }
    res.json(req.user.learning);
  });
}
