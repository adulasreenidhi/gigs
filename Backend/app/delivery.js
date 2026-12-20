import { z } from "zod";
import { Gig } from "./db.js";
import { role, str, url } from "./auth.js";
import { demoSettlement, trust } from "./payments.js";

export const termsFields = {
  deliveryHours: z.int().min(1).max(720).default(48),
  revisionLimit: z.int().min(0).max(5).default(2),
};
export const termsOf = (g) => ({
  deliveryHours: g.deliveryHours ?? 48,
  revisionLimit: g.revisionLimit ?? 2,
});
const student = role("student"),
  recruiter = role("recruiter");
const revisions = (g) => g.history.filter((h) => h.stage === "revision").length;
const checks = z.array(z.int().min(0).max(7)).max(8);
const entry = z.object({
  note: str(1000),
  url: url.optional(),
  proposal: z.enum(["resume", "approve", "cancel"]),
});
const allowed = (g, user) =>
  user.role === "student" ? g.worker === user.id : g.owner === user.id;

export function delivery(api, demo) {
  api.get("/gigs/:id/trust", trust);
  api.get("/gigs/:id/delivery", async (req, res) => {
    const g = await Gig.findById(req.params.id).lean();
    if (!g?.worker || !allowed(g, req.user)) return res.sendStatus(404);
    const { stage, payment, agreement, receipt, history, disputes, reviews } =
      g;
    res.json({
      stage,
      payment,
      agreement,
      receipt,
      history,
      disputes,
      reviews,
      ...termsOf(g),
      title: g.title,
      brief: g.brief,
      rupees: g.rupees,
      requiresAcceptance:
        !agreement && ["assigned", "revision"].includes(stage),
      checklist: g.criteria.map((text, index) => ({
        index,
        text,
        done: g.checked?.includes(index) ?? false,
      })),
      revisionsRemaining: Math.max(0, termsOf(g).revisionLimit - revisions(g)),
      overdue: Boolean(
        agreement &&
        ["assigned", "revision"].includes(stage) &&
        agreement.dueAt < new Date(),
      ),
    });
  });

  // All post-assignment mutations use the same optimistic lock. Evidence and
  // payment changes therefore cannot both win against the same version.
  function action(path, guards, states, handler, method = "post") {
    api[method]("/gigs/:id/" + path, ...guards, async (req, res) => {
      const g = await Gig.findById(req.params.id).lean();
      const conflict = (error) => res.status(409).json({ error });
      if (!g?.worker || !allowed(g, req.user) || !states.includes(g.stage))
        return conflict("Not available to this account or stage");
      const at = new Date();
      const result = handler(g, req.body ?? {}, req.user, at);
      if (typeof result === "string") return conflict(result);
      const { set, event, log = true } = result;
      const filter = {
        _id: g._id,
        stage: g.stage,
        payment: g.payment,
        deliveryVersion: g.deliveryVersion ?? { $exists: false },
      };
      const update = { $set: set, $inc: { deliveryVersion: 1 } };
      if (log)
        update.$push = {
          history: { stage: event?.stage ?? set.stage, at, ...event },
        };
      if (path !== "checklist") {
        update.$push ??= {};
        update.$push.alerts = {
          recipient: req.user.role === "student" ? "owner" : g.worker,
          kind: event?.stage ?? set.stage ?? path,
          at,
        };
      }
      const updated = await Gig.updateOne(filter, update);
      if (!updated.modifiedCount)
        return conflict("Work changed. Refresh before retrying.");
      res.json({
        ok: true,
        stage: set.stage ?? g.stage,
        payment: set.payment ?? g.payment,
      });
    });
  }
  const active = ["assigned", "revision"];
  action("agreement/accept", [student], active, (g, body, u, at) => {
    z.literal(true).parse(body.accept);
    if (g.agreement) return "Agreement already accepted";
    const terms = termsOf(g);
    return {
      set: {
        agreement: {
          ...terms,
          title: g.title,
          brief: g.brief,
          criteria: g.criteria,
          rupees: g.rupees,
          student: u.id,
          recruiter: g.owner,
          acceptedAt: at,
          dueAt: new Date(at.getTime() + terms.deliveryHours * 3600000),
        },
      },
      event: { stage: "terms_accepted" },
    };
  });
  action(
    "checklist",
    [student],
    active,
    (g, body) => {
      if (!g.agreement) return "Accept the agreement first";
      const checked = [...new Set(checks.parse(body.checked))];
      if (checked.some((i) => i >= g.criteria.length))
        return "Unknown criterion";
      return { set: { checked }, log: false };
    },
    "put",
  );
  action("submit", [student], active, (g, body) => {
    if (!g.agreement) return "Accept the agreement first";
    if (!g.criteria.every((_, i) => g.checked?.includes(i)))
      return "Check each agreed deliverable before submitting";
    return {
      set: { stage: "submitted" },
      event: z.object({ url, note: str(800) }).parse(body),
    };
  });
  action("revise", [recruiter], ["submitted"], (g, body) => {
    if (revisions(g) >= termsOf(g).revisionLimit)
      return "Agreed revision limit reached";
    return {
      set: { stage: "revision", checked: [] },
      event: { note: str(600).parse(body.note) },
    };
  });
  action("approve", [recruiter], ["submitted"], () => ({
    set: { stage: "approved", payment: "demo_pending" },
  }));
  action("settle", [recruiter, demo], ["approved"], (g, body, u, at) => {
    const set = demoSettlement(g, at);
    return set
      ? { set, event: { stage: "demo_paid" } }
      : "No unsettled demo approval";
  });
  action("reviews", [], ["approved"], (g, body, u, at) => {
    if (g.payment !== "demo_paid") return "Reviews unlock after settlement";
    const reviews = g.reviews ?? [];
    if (reviews.some((r) => r.author === u.id)) return "Already reviewed";
    const data = z
      .object({ rating: z.int().min(1).max(5), comment: str(500) })
      .parse(body);
    const recipient = g.owner === u.id ? g.worker : g.owner;
    return {
      set: { reviews: [...reviews, { author: u.id, recipient, ...data, at }] },
      log: false,
    };
  });
  action(
    "disputes",
    [],
    [...active, "submitted", "approved"],
    (g, body, u, at) => {
      if (g.payment === "demo_paid") return "Already settled";
      const disputes = g.disputes ?? [];
      const proposal = entry.parse(body);
      if (proposal.proposal === "approve" && g.stage !== "submitted")
        return "Approval requires a submission";
      if (proposal.proposal === "cancel" && g.stage === "approved")
        return "Cannot cancel an approved payment";
      const first = { ...proposal, author: u.id, at };
      return {
        set: {
          stage: "disputed",
          disputes: [
            ...disputes,
            { previous: g.stage, openedAt: at, entries: [first] },
          ],
        },
      };
    },
  );
  action("disputes/escalate", [], ["disputed"], (g, body, u, at) => {
    if (g.escalated) return "Already escalated";
    const current = g.disputes.at(-1);
    current.escalatedAt = at;
    current.escalation = str(900).parse(body.reason);
    return {
      set: { escalated: true, disputes: g.disputes },
      event: { stage: "escalated" },
    };
  });
  action("disputes/respond", [], ["disputed"], (g, body, u, at) => {
    if (g.escalated) return "Awaiting administrator decision";
    const current = g.disputes.at(-1);
    const data = entry.parse(body);
    if (data.proposal === "approve" && current.previous !== "submitted")
      return "Approval requires a submission";
    if (data.proposal === "cancel" && current.previous === "approved")
      return "Cannot cancel an approved payment";
    if (current.entries.length >= 30) return "Response limit reached";
    current.entries.push({ ...data, author: u.id, at });
    return { set: { disputes: g.disputes }, log: false };
  });
  action("disputes/accept", [], ["disputed"], (g, body, u, at) => {
    if (g.escalated) return "Awaiting administrator decision";
    const current = g.disputes.at(-1);
    const last = current.entries.at(-1);
    if (last.author === u.id || String(last._id) !== body.entryId)
      return "Only the other party can accept the latest proposal";
    current.resolvedAt = at;
    current.outcome = last.proposal;
    const set = { disputes: g.disputes, stage: current.previous };
    if (last.proposal === "approve")
      Object.assign(set, { stage: "approved", payment: "demo_pending" });
    if (last.proposal === "cancel")
      Object.assign(set, { stage: "cancelled", payment: "demo_cancelled" });
    return {
      set,
      event: { stage: last.proposal === "resume" ? "resumed" : set.stage },
    };
  });
}
