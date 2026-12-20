import { z } from "zod";
import { Gig, Weekly } from "./db.js";
import { role, str, url } from "./auth.js";
import { page } from "./discovery.js";
import { track } from "./assess.js";
import { ranked, withEvidence } from "./matching.js";

const goals = [500, 1000, 5000, 10000, 25000];
// Up to three tasks from a bounded shortlist. Prefer the fastest route that
// reaches the target, otherwise maximize progress within the time budget.
export function choose(gigs, target, minutes) {
  let best = { tasks: [], potential: 0, minutes: 0, applications: 0 };
  function search(start, path) {
    const reaches = path.potential >= target,
      prior = best.potential >= target;
    const better =
      reaches !== prior
        ? reaches
        : !reaches && path.potential !== best.potential
          ? path.potential > best.potential
          : path.minutes !== best.minutes
            ? path.minutes < best.minutes
            : path.applications < best.applications;
    if (better) best = path;
    if (reaches || path.tasks.length === 3) return;
    for (let i = start; i < gigs.length; i++) {
      const gig = gigs[i];
      if (path.minutes + gig.minutes > minutes) continue;
      search(i + 1, {
        tasks: [...path.tasks, gig],
        minutes: path.minutes + gig.minutes,
        potential: path.potential + gig.rupees,
        applications: path.applications + Number(gig.mode === "apply"),
      });
    }
  }
  search(0, best);
  return best;
}
const themes = [
  "a fictional campus festival",
  "a neighbourhood library",
  "a student-run café",
  "a college sports day",
  "a community book swap",
  "a campus sustainability drive",
];
const tasks = {
  "web design": "Design a mobile information page",
  canva: "Design an event poster",
  writing: "Write two launch captions",
  "video editing": "Edit a 15-second introduction",
  excel: "Prepare a sample expense tracker",
};
export function weekAt(time) {
  // Monday 00:00 India time. Use the date of that Monday across year boundaries.
  const day = 86400000,
    offset = 330 * 60000;
  const monday =
    Math.floor((time + offset + 3 * day) / (7 * day)) * 7 * day - 3 * day;
  return {
    week: new Date(monday).toISOString().slice(0, 10),
    endsAt: new Date(monday + 7 * day - offset),
    theme: themes[Math.floor((monday + 3 * day) / (7 * day)) % themes.length],
  };
}
function challenge(user) {
  const { week, endsAt, theme } = weekAt(Date.now());
  const skill =
    user.skills.map((s) => track(s)?.skill).find((s) => tasks[s]) ?? "writing";
  return {
    week,
    endsAt,
    skill,
    task:
      tasks[skill] +
      " for " +
      theme +
      ". Explain one choice you made for your audience.",
  };
}
export function roadmap(ready, target, minutes) {
  const plan = choose(ready, target, minutes);
  const laterSessions = [];
  let uncovered = Math.max(0, target - plan.potential);
  const used = new Set(plan.tasks);
  while (uncovered > 0 && laterSessions.length < 2) {
    const session = choose(
      ready.filter((g) => !used.has(g)),
      uncovered,
      minutes,
    );
    if (!session.tasks.length) break;
    session.tasks.forEach((g) => used.add(g));
    uncovered = Math.max(0, uncovered - session.potential);
    laterSessions.push(session);
  }
  return { plan, laterSessions, uncovered };
}
export function growth(api) {
  const student = role("student");
  api.get("/me/roadmap", student, async (req, res) => {
    const [profile, totals] = await Promise.all([
      withEvidence(req.user),
      Gig.aggregate([
        {
          $match: {
            worker: req.user.id,
            payment: "demo_paid",
            stage: "approved",
          },
        },
        { $group: { _id: null, paid: { $sum: "$rupees" } } },
      ]),
    ]);
    const paid = totals[0]?.paid ?? 0;
    const next =
      goals.find((g) => g > paid) ?? (Math.floor(paid / 5000) + 1) * 5000;
    const gigs = await ranked(profile, { matched: true, size: 24 });
    const ready = gigs.filter(
      (g) =>
        g.match.fits && !g.match.missing.length && g.payment === "demo_funded",
    );
    const { plan, laterSessions, uncovered } = roadmap(
      ready,
      next - paid,
      profile.minutes,
    );
    res.json({
      demo: true,
      paid,
      availableMinutes: profile.minutes,
      next,
      remaining: next - paid,
      milestones: [...new Set([...goals, next])].map((rupees) => ({
        rupees,
        reached: paid >= rupees,
      })),
      plan,
      uncovered,
      laterSessions,
      nextAction: plan.tasks.length
        ? "view_gigs"
        : profile.skills.length
          ? "explore_radar"
          : "discover_skills",
    });
  });
  api.get("/weekly", student, async (req, res) => {
    const current = challenge(req.user);
    const submission = await Weekly.findOne({
      student: req.user.id,
      week: current.week,
    }).lean();
    res.json({
      ...current,
      ...(submission ? { task: submission.task, skill: submission.skill } : {}),
      submission,
      paid: false,
    });
  });
  api.post("/weekly", student, async (req, res) => {
    const current = challenge(req.user);
    const data = z
      .object({
        week: z.literal(current.week),
        skill: z.literal(current.skill),
        url,
        explanation: str(800).min(20),
      })
      .parse(req.body);
    const saved = await Weekly.create({
      ...data,
      student: req.user.id,
      task: current.task,
    });
    res.status(201).json(saved);
  });
  api.get("/weekly/history", student, async (req, res) =>
    res.json(
      await Weekly.find({ student: req.user.id })
        .sort({ week: -1 })
        .skip((page(req) - 1) * 12)
        .limit(12)
        .lean(),
    ),
  );
}
