import { z } from "zod";
import { Attempt, Evaluation, Gig, Weekly } from "./db.js";
import { str, url, role } from "./auth.js";
import { page } from "./discovery.js";
import { cards, timeline } from "./ratings.js";
import { evaluate, githubSample, defenceQuestions } from "./proof-ai.js";
export const objectId = z.string().regex(/^[a-f0-9]{24}$/);
const skill = str(45).toLowerCase();
const project = z.object({
  kind: z.literal("portfolio"),
  title: str(120),
  url,
  skill,
  contribution: str(1200).min(20),
  paths: z.array(str(140)).min(1).max(3).optional(),
  useAI: z.boolean().default(false),
});
const request = z.union([
  project,
  z.object({ kind: z.enum(["challenge", "weekly"]), id: objectId }),
]);
const student = role("student");
const mark = z.number().min(1).max(5);
export const rubric = z.object({
  quality: mark,
  understanding: mark,
  adaptation: mark,
  feedback: str(1500).min(10),
});
export function grade(kind, input, by) {
  const { quality, understanding, adaptation, feedback } = rubric.parse(input);
  const base = Math.round((quality * 0.7 + understanding * 0.3) * 100) / 100;
  const scores =
    kind === "challenge"
      ? { practical: base, modification: adaptation }
      : { [kind]: Math.round((base * 0.8 + adaptation * 0.2) * 100) / 100 };
  return {
    scores,
    feedback,
    status: "graded",
    item: {
      scores,
      feedback,
      by,
      at: new Date(),
      version: 1,
      quality,
      understanding,
      adaptation,
    },
  };
}
export function evaluations(api, limit) {
  const throttle = limit(5, { keyGenerator: (req) => req.user.id });
  api.get("/me/card", student, async (req, res) =>
    res.json((await cards([req.user], true))[0]),
  );
  api.post("/evaluations", student, throttle, async (req, res) => {
    const input = request.parse(req.body);
    let proof, source, skillName;
    if (input.kind === "portfolio") {
      const { skill, url, title, contribution, paths } = input;
      skillName = skill;
      const parsed = new URL(url);
      if (parsed.username || parsed.password) return res.sendStatus(400);
      source =
        "portfolio:" + parsed.origin + parsed.pathname.replace(/\/$/, "");
      proof = { title, url, contribution };
      if (paths) {
        try {
          proof.github = await githubSample(url, paths);
        } catch {
          return res.status(422).json({
            error:
              "Check the public GitHub repository, selected text files or API availability.",
          });
        }
      }
    } else {
      const weekly = input.kind === "weekly";
      const item = await (weekly ? Weekly : Attempt)
        .findOne({ _id: input.id, student: req.user.id })
        .lean();
      if (!item || (!weekly && !item.revision)) return res.sendStatus(404);
      skillName = item.skill;
      source = input.kind + ":" + item._id;
      proof = weekly
        ? { title: item.task, url: item.url, explanation: item.explanation }
        : {
            title: item.task,
            original: item.original,
            revision: item.revision,
            change: item.change,
          };
    }
    const subject = proof.github?.files[0].path ?? proof.title;
    const generated =
      input.useAI && proof.github
        ? await defenceQuestions(proof, skillName)
        : null;
    const questions = generated ?? [
      "Explain your own contribution to " + subject + " and one limitation.",
      proof.change
        ? "How did you handle this change? " + proof.change
        : "What would you change in " +
          subject +
          " if your audience had only a phone and a slow connection?",
    ];
    const e = await Evaluation.create({
      student: req.user.id,
      kind: input.kind,
      skill: skillName,
      proof,
      source,
      questions,
      status: "defence",
      shared: false,
    });
    res.status(201).json(e);
  });
  api.post(
    "/evaluations/:id/defend",
    student,
    limit(5, { keyGenerator: (req) => req.user.id }),
    async (req, res) => {
      const { answers, useAI } = z
        .object({
          answers: z.array(str(1400).min(20)).length(2),
          useAI: z.boolean().default(false),
        })
        .parse(req.body);
      const filter = {
        _id: req.params.id,
        student: req.user.id,
        status: "defence",
      };
      const e = await Evaluation.findOne(filter).lean();
      if (!e) return res.sendStatus(409);
      // External links are never fetched for AI grading. Human reviewers can inspect linked artifacts.
      const result =
        useAI && e.proof.github ? await evaluate(e, answers) : null;
      const update = { $set: { answers, status: "pending" } };
      if (result) {
        const { item, ...graded } = grade(e.kind, result, "ai");
        Object.assign(update.$set, graded);
        update.$push = { history: item };
      }
      const saved = await Evaluation.findOneAndUpdate(filter, update, {
        returnDocument: "after",
      });
      if (!saved) return res.sendStatus(409);
      res.json(saved);
    },
  );
  api.get("/me/evaluations", student, async (req, res) =>
    res.json(
      await Evaluation.find({ student: req.user.id })
        .sort({ createdAt: -1 })
        .skip((page(req) - 1) * 12)
        .limit(12)
        .lean(),
    ),
  );
  api.put("/evaluations/:id/sharing", student, async (req, res) => {
    const shared = z.boolean().parse(req.body?.shared);
    const result = await Evaluation.updateOne(
      { _id: req.params.id, student: req.user.id, status: "graded" },
      { $set: { shared } },
    );
    if (!result.matchedCount) return res.sendStatus(404);
    res.json({ shared });
  });
  api.post("/evaluations/:id/appeal", student, async (req, res) => {
    const appeal = str(900).parse(req.body?.reason);
    const result = await Evaluation.updateOne(
      {
        _id: req.params.id,
        student: req.user.id,
        status: "graded",
        appeal: { $exists: false },
      },
      {
        $set: { status: "appealed", appeal, shared: false },
        $push: { history: { at: new Date(), withdrawn: true, by: "appeal" } },
      },
    );
    if (!result.modifiedCount) return res.sendStatus(409);
    res.json({ status: "appealed" });
  });
  api.get("/me/rating-history", student, async (req, res) => {
    const [grades, work] = await Promise.all([
      Evaluation.find({ student: req.user.id, "history.0": { $exists: true } })
        .select("skill kind history status")
        .lean(),
      Gig.find({
        worker: req.user.id,
        payment: "demo_paid",
        "reviews.recipient": req.user.id,
      })
        .select("skills reviews")
        .lean(),
    ]);
    const changes = grades.flatMap((e) =>
      e.history.map((h) => ({
        ...h,
        id: e._id,
        kind: e.kind,
        skill: e.skill,
        status: e.status,
      })),
    );
    for (const g of work) {
      const review = g.reviews.find((r) => r.recipient === req.user.id);
      changes.push({
        id: g._id,
        skills: g.skills,
        kind: "professional",
        at: review.at,
        scores: { professional: review.rating },
      });
    }
    const start = (page(req) - 1) * 20;
    res.json(timeline(changes).slice(start, start + 20));
  });
}
