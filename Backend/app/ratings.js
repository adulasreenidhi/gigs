import { badge } from "./mobile.js";
import { Evaluation, Gig } from "./db.js";
export const weights = {
  practical: 30,
  portfolio: 25,
  modification: 20,
  weekly: 10,
  professional: 15,
};
const round = (n) => Math.round(n * 100) / 100;
const mean = (ns) =>
  ns.length ? round(ns.reduce((a, b) => a + b, 0) / ns.length) : null;
function summarize(records) {
  const components = {};
  let points = 0,
    total = 0;
  for (const [key, weight] of Object.entries(weights)) {
    const score = mean(
      records.map((e) => e.scores[key]).filter(Number.isFinite),
    );
    if (score !== null) {
      components[key] = score;
      points += weight * score;
      total += weight;
    }
  }
  const rating = total ? round(points / total) : null;
  const level =
    rating === null
      ? "Explorer"
      : rating >= 4.6
        ? "Expert"
        : rating >= 4
          ? "Advanced"
          : rating >= 3
            ? "Skilled"
            : rating >= 2
              ? "Emerging"
              : "Learner";
  const count = records.filter((r) => Object.keys(r.scores).length).length;
  const confidence =
    count === 0
      ? "unrated"
      : count >= 5 && Object.keys(components).length >= 3
        ? "high"
        : count >= 2
          ? "moderate"
          : "preliminary";
  return { rating, level, confidence, components, count };
}
// Replay regrades by replacing the original evidence rather than counting it twice.
export function timeline(changes) {
  const active = new Map();
  let rating = null;
  return changes
    .sort((a, b) => a.at - b.at)
    .map((change) => {
      const before = rating;
      const key = String(change.id);
      if (change.withdrawn) active.delete(key);
      else active.set(key, change);
      rating = summarize([...active.values()]).rating;
      return { ...change, before, after: rating };
    })
    .reverse();
}
export function makeCard(u, records) {
  const skills = [
    ...new Set([...u.skills, ...records.flatMap((r) => r.skills)]),
  ];
  return {
    id: String(u._id),
    verification: badge(u),
    name: u.name,
    minutes: u.minutes,
    version: 1,
    ...summarize(records),
    reliability: mean(
      records.map((r) => r.scores.professional).filter(Number.isFinite),
    ),
    skills: skills.map((skill) => ({
      skill,
      ...summarize(records.filter((r) => r.skills.includes(skill))),
    })),
    work: records.map(({ title, skills, kind }) => ({ title, skills, kind })),
  };
}
export async function cards(users, own = false) {
  const ids = users.map((u) => String(u._id));
  const [grades, gigs] = await Promise.all([
    Evaluation.find({
      student: { $in: ids },
      status: "graded",
      ...(own ? {} : { shared: true }),
    })
      .select("student skill kind scores proof.title updatedAt")
      .lean(),
    Gig.find({ worker: { $in: ids }, payment: "demo_paid", stage: "approved" })
      .select("title skills worker reviews receipt.at")
      .lean(),
  ]);
  const rows = new Map(ids.map((id) => [id, []]));
  for (const e of grades)
    rows.get(e.student).push({
      title: e.proof.title,
      skills: [e.skill],
      scores: e.scores,
      kind: e.kind,
    });
  for (const g of gigs) {
    const rating = g.reviews.find((r) => r.recipient === g.worker)?.rating;
    rows.get(g.worker).push({
      title: "Completed " + g.skills.join(", ") + " gig",
      kind: "paid",
      skills: g.skills,
      scores: rating ? { professional: rating } : {},
    });
  }
  return users.map((u) => makeCard(u, rows.get(String(u._id))));
}
