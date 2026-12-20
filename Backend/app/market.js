import { z } from "zod";
import { Gig, User, Service, Saved } from "./db.js";
import { role, str } from "./auth.js";
import { page } from "./discovery.js";

const student = role("student"),
  recruiter = role("recruiter");
const fields = "name skills minutes";
const list = (req) => ({ skip: (page(req) - 1) * 12, limit: 12 });
async function visibleTalent(owner, target) {
  return (
    (await Service.exists({ seller: target, active: true })) ||
    Gig.exists({
      owner,
      stage: { $nin: ["withdrawn", "declined"] },
      "applications.student": target,
    })
  );
}
export async function invite(req, res, terms, invitee, origin) {
  const at = new Date();
  const gig = await Gig.create({
    ...terms,
    invitee,
    origin,
    owner: req.user.id,
    company: req.user.name,
    mode: "invitation",
    stage: "invited",
    payment: "demo_funded",
    history: [{ stage: "invited", at }],
    alerts: [{ recipient: invitee, kind: "invited", at }],
  });
  res.status(201).json({ id: gig.id, stage: gig.stage });
}
export function market(api, posting, demo, limit) {
  const scope = posting.omit({ mode: true });
  const listing = scope.extend({ active: z.boolean().default(true) });
  const throttle = limit(10, { keyGenerator: (req) => req.user.id });
  async function publish(req, res) {
    const data = listing.parse(req.body);
    if (data.active && data.skills.some((s) => !req.user.skills.includes(s)))
      return res
        .status(400)
        .json({ error: "List the offered skills in your profile first." });
    if (!req.params.id)
      return res
        .status(201)
        .json(await Service.create({ ...data, seller: req.user.id }));
    const changed = await Service.findOneAndUpdate(
      { _id: req.params.id, seller: req.user.id },
      { $set: data },
      { returnDocument: "after" },
    );
    if (!changed) return res.sendStatus(404);
    res.json(changed);
  }
  api.post("/services", student, publish);
  api.put("/services/:id", student, publish);
  api.get("/services", async (req, res) => {
    const filter = { active: true };
    if (req.query.skill)
      filter.skills = str(45).toLowerCase().parse(req.query.skill);
    const services = await Service.find(filter, null, list(req))
      .sort({ updatedAt: -1, _id: -1 })
      .lean();
    const users = await User.find({
      _id: { $in: services.map((s) => s.seller) },
    })
      .select("name")
      .lean();
    const names = new Map(users.map((u) => [String(u._id), u.name]));
    res.json(services.map((s) => ({ ...s, name: names.get(s.seller) })));
  });
  api.get("/me/services", student, async (req, res) =>
    res.json(
      await Service.find({ seller: req.user.id }, null, list(req))
        .sort({ updatedAt: -1, _id: -1 })
        .lean(),
    ),
  );
  api.post(
    "/services/:id/book",
    recruiter,
    demo,
    throttle,
    async (req, res) => {
      const service = await Service.findOne({
        _id: req.params.id,
        active: true,
      }).lean();
      if (!service) return res.sendStatus(404);
      const note = str(900).parse(req.body?.note);
      await invite(
        req,
        res,
        {
          ...scope.parse(service),
          brief: service.brief + "\nClient request: " + note,
        },
        service.seller,
        "service:" + service._id,
      );
    },
  );
  api.post("/gigs/:id/rehire", recruiter, demo, throttle, async (req, res) => {
    const previous = await Gig.findOne({
      _id: req.params.id,
      owner: req.user.id,
      stage: "approved",
      payment: "demo_paid",
    }).lean();
    if (!previous?.worker) return res.sendStatus(404);
    await invite(
      req,
      res,
      scope.parse(req.body),
      previous.worker,
      "rehire:" + previous._id,
    );
  });
  api.get("/invitations", async (req, res) => {
    const where =
      req.user.role === "student"
        ? { invitee: req.user.id }
        : { owner: req.user.id };
    res.json(
      await Gig.find({ ...where, stage: "invited" }, null, list(req))
        .select(
          "title company skills criteria brief rupees minutes revisionLimit deliveryHours createdAt invitee origin",
        )
        .sort({ createdAt: -1, _id: -1 })
        .lean(),
    );
  });
  for (const action of ["accept", "decline", "withdraw"]) {
    const accept = action === "accept",
      withdraw = action === "withdraw";
    api.post(
      "/invitations/:id/" + action,
      withdraw ? recruiter : student,
      async (req, res) => {
        const at = new Date(),
          stage = accept ? "assigned" : withdraw ? "withdrawn" : "declined";
        const result = await Gig.findOneAndUpdate(
          {
            _id: req.params.id,
            stage: "invited",
            [withdraw ? "owner" : "invitee"]: req.user.id,
          },
          {
            $set: {
              stage,
              ...(accept
                ? { worker: req.user.id }
                : { payment: "demo_cancelled" }),
            },
            $push: {
              history: { stage, at },
              alerts: {
                recipient: withdraw ? "invitee" : "owner",
                kind: stage,
                at,
              },
              ...(accept ? { applications: { student: req.user.id, at } } : {}),
            },
          },
          { returnDocument: "after" },
        );
        if (!result) return res.sendStatus(409);
        res.json({ id: result.id, stage });
      },
    );
  }
  // Students bookmark gigs, recruiters build a private pool of past applicants and sellers.
  for (const [route, guard, isTalent] of [
    ["saved", student, false],
    ["talent", recruiter, true],
  ]) {
    api.put("/" + route + "/:id", guard, async (req, res) => {
      const owner = req.user.id,
        target = req.params.id;
      const valid = isTalent
        ? await visibleTalent(owner, target)
        : await Gig.exists({ _id: target, stage: "open" });
      if (!valid) return res.sendStatus(404);
      await Saved.updateOne(
        { owner, target },
        { $setOnInsert: { owner, target } },
        { upsert: true },
      );
      res.json({ saved: true });
    });
    api.delete("/" + route + "/:id", guard, async (req, res) => {
      await Saved.deleteOne({ owner: req.user.id, target: req.params.id });
      res.json({ saved: false });
    });
    api.get("/" + route, guard, async (req, res) => {
      const entries = await Saved.find({ owner: req.user.id }, null, list(req))
        .sort({ createdAt: -1, _id: -1 })
        .lean();
      let ids = entries.map((e) => e.target);
      if (isTalent) {
        const [active, applicants] = await Promise.all([
          Service.distinct("seller", { seller: { $in: ids }, active: true }),
          Gig.distinct("applications.student", {
            owner: req.user.id,
            stage: { $nin: ["withdrawn", "declined"] },
            "applications.student": { $in: ids },
          }),
        ]);
        const visible = new Set([...active, ...applicants]);
        ids = ids.filter((id) => visible.has(id));
      }
      const records = isTalent
        ? await User.find({ _id: { $in: ids } })
            .select(fields)
            .lean()
        : await Gig.find({ _id: { $in: ids } })
            .select("title company rupees skills minutes mode stage")
            .lean();
      res.json(
        ids
          .map((key) => records.find((r) => String(r._id) === key))
          .filter(Boolean),
      );
    });
  }
  api.post(
    "/talent/:id/invite",
    recruiter,
    demo,
    throttle,
    async (req, res) => {
      if (
        !(await Saved.exists({ owner: req.user.id, target: req.params.id })) ||
        !(await visibleTalent(req.user.id, req.params.id))
      )
        return res.sendStatus(404);
      await invite(req, res, scope.parse(req.body), req.params.id, "talent");
    },
  );
}
