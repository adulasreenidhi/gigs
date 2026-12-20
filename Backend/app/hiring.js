import { z } from "zod";
import { Gig, User } from "./db.js";
import { str, url, role } from "./auth.js";
import { cards } from "./ratings.js";
import { match, related } from "./matching.js";
import { page } from "./discovery.js";
import { invite } from "./market.js";
import { objectId } from "./evaluations.js";

export function candidate(user, card, g) {
  const fit = match(user, g);
  const ratings = card.skills.filter(
    (s) => g.skills.includes(s.skill) && s.rating != null,
  );
  const relevant = card.work.filter((w) =>
    w.skills.some((s) => g.skills.includes(s)),
  );
  const paid = card.work.filter((w) => w.kind === "paid").length;
  const criteria = [
    [
      "skills",
      30,
      (fit.exact.length + fit.related.length * 0.5) / g.skills.length,
    ],
    ["availability", 10, Math.min(1, user.minutes / g.minutes)],
    [
      "skillRating",
      25,
      ratings.length
        ? ratings.reduce((n, r) => n + r.rating, 0) / (5 * ratings.length)
        : null,
    ],
    ["work", 20, Math.min(1, relevant.length / 2)],
    ["ace", 10, card.rating === null ? null : card.rating / 5],
    ["reliability", 5, card.reliability === null ? null : card.reliability / 5],
  ].filter((c) => c[2] !== null);
  const score = Math.round(
    (100 * criteria.reduce((sum, [, w, v]) => sum + w * v, 0)) /
      criteria.reduce((sum, [, w]) => sum + w, 0),
  );
  return {
    student: card.id,
    card: { ...card, work: relevant.slice(0, 6) },
    firstChance: paid === 0,
    score,
    exact: fit.exact,
    related: fit.related,
    missing: fit.missing,
    fits: fit.fits,
    relevant: relevant.length,
    invited: g.outreach?.includes(card.id) ?? false,
    factors: Object.fromEntries(
      criteria.map(([name, , v]) => [name, Math.round(v * 100)]),
    ),
  };
}
function eligible(g) {
  return {
    role: "student",
    discoverable: true,
    suspended: { $ne: true },
    skills: { $in: [...g.skills, ...related(g.skills)] },
    ...(g.device === "computer" ? { device: { $ne: "phone" } } : {}),
  };
}
export async function recommendations(g, firstChance = false, offset = 0) {
  const people = await User.find({
    ...eligible(g),
    _id: { $nin: (g.applications ?? []).map((a) => a.student) },
  })
    .select("name minutes skills role mobileMode studentUntil")
    .lean();
  const profiles = await cards(people);
  const ranked = people
    .map((u, i) => candidate(u, profiles[i], g))
    .filter(
      (c) =>
        (!firstChance || c.firstChance) &&
        (g.mode !== "instant" || (!c.missing.length && c.fits)),
    );
  return ranked
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.relevant - a.relevant ||
        a.student.localeCompare(b.student),
    )
    .slice(offset, offset + 12);
}
export function hiring(api, posting, demo, limit) {
  const recruiter = role("recruiter");
  api.put("/me/business", recruiter, async (req, res) => {
    const data = z
      .object({
        category: str(80),
        city: str(80),
        website: url.optional(),
        contact: z.email().max(254),
      })
      .parse(req.body);
    req.user.business = { ...data, status: "pending", submitted: new Date() };
    await req.user.save();
    res.json(req.user.business);
  });
  async function owned(req, res, next) {
    const gig = await Gig.findOne({
      _id: req.params.id,
      owner: req.user.id,
      mode: { $in: ["apply", "instant"] },
      stage: "open",
    }).lean();
    if (!gig) return res.sendStatus(404);
    req.listing = gig;
    next();
  }
  api.get("/gigs/:id/recommendations", recruiter, owned, async (req, res) =>
    res.json(
      await recommendations(
        req.listing,
        req.query.firstChance === "true",
        (page(req) - 1) * 12,
      ),
    ),
  );
  api.post("/gigs/:id/compare", recruiter, owned, async (req, res) => {
    const ids = z.array(objectId).min(1).max(4).parse(req.body?.students);
    const g = req.listing;
    const people = await User.find({
      _id: { $in: ids },
      $or: [
        eligible(g),
        {
          _id: { $in: g.applications.map((a) => a.student) },
          suspended: { $ne: true },
        },
      ],
    })
      .select("name minutes skills role mobileMode studentUntil")
      .lean();
    if (people.length !== ids.length) return res.sendStatus(404);
    const profiles = await cards(people);
    res.json(people.map((u, i) => candidate(u, profiles[i], g)));
  });
  const throttle = limit(12, { keyGenerator: (req) => req.user.id });
  api.post("/gigs/:id/invite", recruiter, throttle, owned, async (req, res) => {
    const student = objectId.parse(req.body?.student);
    const g = req.listing;
    const user = await User.findOne({ ...eligible(g), _id: student }).lean();
    if (
      !user ||
      (g.mode === "instant" && !match(user, g).meetsInstantRequirements)
    )
      return res.sendStatus(404);
    const result = await Gig.updateOne(
      {
        _id: g._id,
        stage: "open",
        outreach: { $ne: student },
        "outreach.49": { $exists: false },
        "applications.student": { $ne: student },
        "applications.49": { $exists: false },
      },
      {
        $push: {
          outreach: student,
          alerts: {
            recipient: student,
            kind: "invited_to_apply",
            at: new Date(),
          },
        },
      },
    );
    if (!result.modifiedCount) return res.sendStatus(409);
    res.json({ sent: true });
  });
  api.post(
    "/gigs/:id/trial",
    recruiter,
    demo,
    throttle,
    owned,
    async (req, res) => {
      const g = req.listing;
      const { student, ...terms } = posting
        .omit({ mode: true })
        .extend({ student: objectId })
        .parse(req.body);
      if (
        !(await User.exists({
          _id: student,
          $or: [
            eligible(g),
            {
              _id: { $in: g.applications.map((a) => a.student) },
              suspended: { $ne: true },
            },
          ],
        }))
      )
        return res.sendStatus(404);
      await invite(req, res, terms, student, "trial:" + g._id);
    },
  );
}
