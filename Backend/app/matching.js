import { Attempt, Gig } from "./db.js";

// Related tools give partial credit, never permission to claim an instant task.
const families = [
  [
    "web design",
    "figma",
    "ui",
    "ux",
    "ui design",
    "landing page",
    "website design",
  ],
  ["canva", "graphic design", "photoshop", "poster design"],
  ["writing", "copywriting", "content writing", "captions"],
  ["excel", "google sheets", "spreadsheets"],
  ["video editing", "premiere pro", "capcut", "davinci resolve"],
  ["web development", "react", "javascript", "html", "css"],
];
export function related(skills) {
  return families
    .filter((group) => group.some((s) => skills.includes(s)))
    .flat()
    .filter((s) => !skills.includes(s));
}
export async function evidenceFor(people) {
  const ids = people.map((p) => String(p._id));
  const [practice, approved] = await Promise.all([
    Attempt.find({
      student: { $in: ids },
      shared: true,
      "revision.at": { $exists: true },
    })
      .select("student skill")
      .lean(),
    Gig.aggregate([
      { $match: { worker: { $in: ids }, stage: "approved" } },
      { $unwind: "$skills" },
      { $group: { _id: "$worker", skills: { $addToSet: "$skills" } } },
    ]),
  ]);
  const byId = new Map(ids.map((id) => [id, { practice: [], approved: [] }]));
  for (const p of practice) byId.get(p.student).practice.push(p.skill);
  for (const g of approved) byId.get(g._id).approved = g.skills;
  return byId;
}
export async function withEvidence(user) {
  const evidence = (await evidenceFor([user])).get(user.id);
  return {
    id: user.id,
    skills: user.skills,
    minutes: user.minutes,
    evidence,
    device: user.device,
  };
}
export function match(user, gig) {
  const exact = gig.skills.filter((s) => user.skills.includes(s));
  const missing = gig.skills.filter((s) => !exact.includes(s));
  const partial = missing.filter((s) => related(user.skills).includes(s));
  const fits = gig.minutes <= user.minutes;
  const practice = exact.filter((s) => user.evidence?.practice.includes(s));
  const approved = exact.filter((s) => user.evidence?.approved.includes(s));
  const score = Math.round(
    (80 * exact.length + 40 * partial.length) / gig.skills.length +
      (fits ? 20 : 0),
  );
  return {
    score,
    exact,
    missing,
    related: partial,
    fits,
    extraMinutes: Math.max(0, gig.minutes - user.minutes),
    practice,
    approved,
    proofCount: new Set([...practice, ...approved]).size,
    meetsInstantRequirements: fits && !missing.length,
  };
}
export function compare(a, b) {
  return (
    b.match.score - a.match.score || b.match.proofCount - a.match.proofCount
  );
}
export async function ranked(
  user,
  { matched = false, offset = 0, size = 12, since } = {},
) {
  const partial = related(user.skills);
  const proof = [...user.evidence.practice, ...user.evidence.approved].filter(
    (s) => user.skills.includes(s),
  );
  const filter = {
    stage: "open",
    "applications.student": { $ne: user.id },
    "applications.49": { $exists: false },
  };
  if (matched) filter.skills = { $in: [...user.skills, ...partial] };
  if (user.device === "phone") filter.device = { $ne: "computer" };
  if (since)
    Object.assign(filter, {
      createdAt: { $gte: since },
      minutes: { $lte: user.minutes },
    });
  const count = (values) => ({
    $size: { $setIntersection: ["$skills", { $literal: values }] },
  });
  const results = await Gig.aggregate([
    { $match: filter },
    {
      $match: {
        $or: [
          { mode: "apply" },
          {
            mode: "instant",
            minutes: { $lte: user.minutes },
            payment: "demo_funded",
            $expr: { $setIsSubset: ["$skills", { $literal: user.skills }] },
          },
        ],
      },
    },
    {
      $project: {
        title: 1,
        device: 1,
        beginner: 1,
        teamId: 1,
        deliveryHours: { $ifNull: ["$deliveryHours", 48] },
        revisionLimit: { $ifNull: ["$revisionLimit", 2] },
        skills: 1,
        minutes: 1,
        rupees: 1,
        mode: 1,
        company: 1,
        payment: 1,
        createdAt: 1,
        stage: 1,
        proof: count(proof),
        rank: {
          $floor: {
            $add: [
              0.5,
              {
                $divide: [
                  {
                    $add: [
                      { $multiply: [80, count(user.skills)] },
                      { $multiply: [40, count(partial)] },
                    ],
                  },
                  { $size: "$skills" },
                ],
              },
              { $cond: [{ $lte: ["$minutes", user.minutes] }, 20, 0] },
            ],
          },
        },
      },
    },
    { $sort: { rank: -1, proof: -1, createdAt: -1, _id: -1 } },
    { $skip: offset },
    { $limit: size },
    { $unset: ["rank", "proof"] },
  ]);
  return results.map((g) => ({ ...g, match: match(user, g) }));
}
