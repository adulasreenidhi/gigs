import { badge } from "./mobile.js";
import { Gig, User } from "./db.js";
import { page } from "./discovery.js";

// This adapter can only produce simulated receipts. A live adapter needs a
// separate initiation flow and a verified provider event before marking paid.
export function demoSettlement(gig, at) {
  if (gig.stage !== "approved" || gig.payment !== "demo_pending" || gig.receipt)
    return null;
  return {
    payment: "demo_paid",
    receipt: {
      provider: "demo",
      reference: "DEMO-" + gig._id,
      rupees: gig.rupees,
      at,
    },
  };
}
export async function earnings(req, res) {
  const filter = { worker: req.user.id };
  const [summary, items] = await Promise.all([
    Gig.aggregate([
      { $match: filter },
      {
        $group: {
          _id: { stage: "$stage", payment: "$payment" },
          total: { $sum: "$rupees" },
        },
      },
    ]),
    Gig.find(filter)
      .select("title company rupees stage payment receipt updatedAt")
      .sort({ updatedAt: -1, _id: -1 })
      .skip((page(req) - 1) * 12)
      .limit(12)
      .lean(),
  ]);
  const totals = {
    inProgress: 0,
    awaitingReview: 0,
    approved: 0,
    onHold: 0,
    paid: 0,
  };
  for (const {
    _id: { stage, payment },
    total,
  } of summary) {
    if (stage === "disputed") totals.onHold += total;
    else if (stage === "submitted") totals.awaitingReview += total;
    else if (["assigned", "revision"].includes(stage))
      totals.inProgress += total;
    else if (stage === "approved" && payment === "demo_paid")
      totals.paid += total;
    else if (stage === "approved" && payment === "demo_pending")
      totals.approved += total;
  }
  res.json({
    demo: true,
    currency: "INR",
    goal: 500,
    ...totals,
    pending: totals.approved,
    remaining: Math.max(0, 500 - totals.paid),
    items,
  });
}
export async function trust(req, res) {
  const gig = await Gig.findById(req.params.id)
    .select("owner company stage worker invitee applications.student")
    .lean();
  if (
    !gig ||
    !(
      gig.owner === req.user.id ||
      gig.invitee === req.user.id ||
      gig.stage === "open" ||
      gig.applications.some((a) => a.student === req.user.id)
    )
  )
    return res.sendStatus(404);
  const [stats] = await Gig.aggregate([
    { $match: { owner: gig.owner, worker: { $exists: true } } },
    {
      $project: {
        payment: 1,
        stage: 1,
        events: {
          $filter: {
            input: "$history",
            as: "h",
            cond: { $in: ["$$h.stage", ["submitted", "approved", "revision"]] },
          },
        },
        feedback: {
          $filter: {
            input: { $ifNull: ["$reviews", []] },
            as: "r",
            cond: { $eq: ["$$r.recipient", gig.owner] },
          },
        },
      },
    },
    {
      $set: {
        first: { $arrayElemAt: ["$events", 0] },
        response: { $arrayElemAt: ["$events", 1] },
        rating: { $arrayElemAt: ["$feedback.rating", 0] },
      },
    },
    {
      $set: {
        responseMinutes: {
          $cond: [
            {
              $and: [
                { $eq: ["$first.stage", "submitted"] },
                { $in: ["$response.stage", ["revision", "approved"]] },
              ],
            },
            { $divide: [{ $subtract: ["$response.at", "$first.at"] }, 60000] },
            null,
          ],
        },
      },
    },
    {
      $group: {
        _id: null,
        assignments: { $sum: 1 },
        completed: { $sum: { $cond: [{ $eq: ["$stage", "approved"] }, 1, 0] } },
        paid: { $sum: { $cond: [{ $eq: ["$payment", "demo_paid"] }, 1, 0] } },
        openDisputes: {
          $sum: { $cond: [{ $eq: ["$stage", "disputed"] }, 1, 0] },
        },
        rating: { $avg: "$rating" },
        reviews: { $sum: { $cond: [{ $isNumber: "$rating" }, 1, 0] } },
        avgFirstReviewMinutes: { $avg: "$responseMinutes" },
        responses: {
          $sum: { $cond: [{ $isNumber: "$responseMinutes" }, 1, 0] },
        },
      },
    },
    { $project: { _id: 0 } },
  ]);
  res.json({
    company: gig.company,
    demo: true,
    ...badge(
      (await User.findById(gig.owner)
        .select("role suspended business.status mobileMode")
        .lean()) ?? {},
    ),
    ...(stats ?? {
      assignments: 0,
      completed: 0,
      paid: 0,
      openDisputes: 0,
      reviews: 0,
      rating: null,
      responses: 0,
      avgFirstReviewMinutes: null,
    }),
  });
}
