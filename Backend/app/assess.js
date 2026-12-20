import { randomInt } from "node:crypto";
import { z } from "zod";
import { Attempt, Gig, User, Template } from "./db.js";
import { role, str, url } from "./auth.js";
import { cards } from "./ratings.js";

// Fictional tasks are reusable across employers. Only reveal a change after submission.
const catalog = [
  [
    "web design",
    /\b(web(?:site|sites|page|pages)?|figma|html|react|ui|ux|landing page)\b/i,
    "Design a mobile café page with hours, a menu and directions.",
    "Make the menu usable on a slow phone without photos.",
    "Add a clear holiday closure and a link to book a table.",
    "a mobile menu page mockup",
  ],
  [
    "canva",
    /\b(canva|poster[s]?|flyers?|graphic design)\b/i,
    "Create a square poster for a fictional Friday campus fair.",
    "Adapt the layout for a vertical story.",
    "Replace the date with a postponement notice and retain the visual hierarchy.",
    "one promotional poster",
  ],
  [
    "writing",
    /\b(writ\w*|blog\w*|captions?|copywriting|articles?)\b/i,
    "Write two launch captions for a fictional campus library.",
    "Rewrite one for parents in under 30 words.",
    "Turn one into a formal invitation for faculty.",
    "three launch captions",
  ],
  [
    "video editing",
    /\b(reels?|video[s]?|capcut|premiere)\b/i,
    "Cut a 15-second study tip reel using your own footage.",
    "Make it understandable without audio.",
    "Trim it to eight seconds while keeping the main point.",
    "one short captioned reel",
  ],
  [
    "excel",
    /\b(excel|sheets|spreadsheet[s]?|csv)\b/i,
    "Build a sample inventory sheet with quantity, price and totals for five items.",
    "Flag stock below three units automatically.",
    "Add a discount column and update totals.",
    "a simple inventory tracker",
  ],
].map(([skill, pattern, task, a, b, offer]) => ({
  skill,
  pattern,
  task,
  changes: [a, b],
  offer,
}));
export const track = (s) =>
  catalog.find((c) => c.skill === s) || catalog.find((c) => c.pattern.test(s));
export async function templates() {
  const all = new Map(catalog.map((c) => [c.skill, c]));
  for (const t of await Template.find().lean()) all.set(t.skill, t);
  return all;
}
const sample = z.object({
  url,
  explanation: str(800).min(20),
  tools: str(200),
});
const student = role("student");
const id = z.string().regex(/^[a-f0-9]{24}$/);
export async function passport(person, own = false) {
  const student = String(person._id);
  const [rated, attempts, completed, ratings] = await Promise.all([
    cards([person], own),
    Attempt.find({
      student,
      ...(own ? {} : { shared: true, "revision.at": { $exists: true } }),
    })
      .select("-student -__v")
      .lean(),
    Gig.aggregate([
      { $match: { worker: student, stage: "approved" } },
      { $unwind: "$skills" },
      { $group: { _id: "$skills", count: { $sum: 1 } } },
    ]),
    Gig.aggregate([
      { $match: { worker: student, payment: "demo_paid" } },
      { $unwind: "$reviews" },
      { $match: { "reviews.recipient": student } },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          average: { $avg: "$reviews.rating" },
        },
      },
      { $project: { _id: 0 } },
    ]),
  ]);
  return {
    name: person.name,
    card: rated[0],
    demoReviews: ratings[0] ?? { count: 0, average: null },
    declared: person.skills,
    portfolio: person.portfolio,
    practice: attempts.map((a) => ({
      ...a,
      status: a.revision
        ? "submitted_unreviewed"
        : a.original
          ? "change_requested"
          : "started",
    })),
    approvedDemoGigsBySkill: completed.map((c) => ({
      skill: c._id,
      count: c.count,
    })),
  };
}
export function assess(api) {
  api.post("/skills/discover", student, (req, res) => {
    const { activity, tools } = z
      .object({ activity: str(800), tools: str(300).optional() })
      .parse(req.body);
    const suggestions = catalog.flatMap((c) => {
      const keyword = c.pattern.exec(activity + " " + (tools || ""))?.[0];
      return keyword ? [{ skill: c.skill, keyword, offer: c.offer }] : [];
    });
    res.json({
      suggestions,
      question: !tools
        ? "Which tools did you use?"
        : suggestions.length
          ? "Which of these would you like to add to your profile?"
          : "What did you create, and who used it?",
      choices: catalog.map((c) => c.skill),
    });
  });
  api.get("/challenges", student, async (req, res) =>
    res.json(
      [...(await templates()).values()].map(({ skill, task }) => ({
        skill,
        task,
        recommended: req.user.skills.some(
          (s) => s === skill || track(s)?.skill === skill,
        ),
      })),
    ),
  );
  api.post("/challenges", student, async (req, res) => {
    const key = str(45).toLowerCase().parse(req.body?.skill);
    const all = await templates();
    const definition = all.get(key) ?? all.get(track(key)?.skill);
    if (!definition) return res.sendStatus(400);
    const { task, skill, changes } = definition;
    const attempt = await Attempt.findOneAndUpdate(
      { student: req.user.id, skill },
      { $setOnInsert: { task, changes } },
      { upsert: true, returnDocument: "after" },
    );
    res.json(attempt);
  });
  for (const phase of ["original", "revision"]) {
    api.post("/challenges/:id/" + phase, student, async (req, res) => {
      const data = sample.parse(req.body);
      const filter = {
        _id: req.params.id,
        student: req.user.id,
        [phase]: { $exists: false },
      };
      if (phase === "revision") filter["original.at"] = { $exists: true };
      const attempt = await Attempt.findOne(filter).select("+changes");
      if (!attempt) return res.sendStatus(409);
      if (
        phase === "revision" &&
        attempt.original.explanation === data.explanation
      )
        return res
          .status(400)
          .json({ error: "Describe the change you made in your revision." });
      const update = { [phase]: { ...data, at: new Date() } };
      if (phase === "original") {
        const changes = attempt.changes ?? track(attempt.skill).changes;
        update.change = changes[randomInt(changes.length)];
      }
      const saved = await Attempt.findOneAndUpdate(
        filter,
        { $set: update },
        { returnDocument: "after" },
      );
      if (!saved) return res.sendStatus(409);
      res.json(saved);
    });
  }
  api.put("/challenges/:id/sharing", student, async (req, res) => {
    const shared = z.boolean().parse(req.body?.shared);
    const a = await Attempt.findOneAndUpdate(
      {
        _id: req.params.id,
        student: req.user.id,
        "revision.at": { $exists: true },
      },
      { $set: { shared } },
      { returnDocument: "after" },
    );
    if (!a) return res.sendStatus(404);
    res.json({ shared: a.shared });
  });
  api.get("/me/passport", student, async (req, res) =>
    res.json(await passport(req.user, true)),
  );
  api.get(
    "/gigs/:id/applicants/:studentId/passport",
    role("recruiter"),
    async (req, res) => {
      const student = id.parse(req.params.studentId);
      if (
        !(await Gig.exists({
          _id: req.params.id,
          owner: req.user.id,
          "applications.student": student,
        }))
      )
        return res.sendStatus(404);
      const person = await User.findById(student).select(
        "name skills portfolio role mobileMode studentUntil",
      );
      if (!person) return res.sendStatus(404);
      res.json(await passport(person));
    },
  );
}
