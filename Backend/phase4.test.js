import assert from "node:assert/strict";
export async function phase4(t, call, a, b, r, x, post, base) {
  const g = await post({
    criteria: ["PNG", "Mobile preview"],
    deliveryHours: 12,
    revisionLimit: 1,
    rupees: 250,
  });
  const request = (suffix, user, body, status, method) =>
    call(g + "/" + suffix, user, body, status, method);
  const check = (indices) =>
    request("checklist", a, { checked: indices }, 200, "PUT");
  const sample = {
    url: "https://example.org/proof",
    note: "Preview and poster",
  };
  const delivery = () => request("delivery", a);
  const earnings = () => call("earnings", a);
  const before = await earnings();
  await t.test(
    "only selected worker accepts terms and completes the agreed checklist",
    async () => {
      await request("apply", a, {});
      await request("apply", b, {});
      await request("select", r, { studentId: a.id });
      await request("submit", a, sample, 409);
      await request("agreement/accept", b, { accept: true }, 409);
      await request("agreement/accept", a, { accept: true });
      await request("agreement/accept", a, { accept: true }, 409);
      const { agreement } = await delivery();
      assert.equal(
        Date.parse(agreement.dueAt) - Date.parse(agreement.acceptedAt),
        12 * 3600000,
      );
      assert.equal(agreement.rupees, 250);
      await check([0]);
      await request("submit", a, sample, 409);
      await check([0, 1]);
      await request("submit", a, sample);
      assert.equal(
        (await earnings()).awaitingReview,
        before.awaitingReview + 250,
      );
      await request("revise", r, { note: "Update the logo" });
      await request("submit", a, sample, 409);
      await check([0, 1]);
      await request("submit", a, sample);
      await request("revise", r, { note: "One more change" }, 409);
      assert.equal((await delivery()).revisionsRemaining, 0);
    },
  );
  await t.test(
    "private dispute evidence, frozen work and two-party agreement",
    async () => {
      const msg = {
        proposal: "approve",
        note: "Requirements met",
        url: "https://example.org/private",
      };
      await request("disputes", x, msg, 409);
      await request("disputes", a, msg);
      assert.equal((await earnings()).onHold, 250);
      await request("delivery", b, undefined, 404);
      assert.ok(!JSON.stringify(await call(g, b)).includes("private"));
      await request("approve", r, {}, 409);
      const latest = async () =>
        String((await delivery()).disputes.at(-1).entries.at(-1)._id);
      const first = await latest();
      await request("disputes/accept", a, { entryId: first }, 409);
      await request("disputes/respond", r, {
        proposal: "resume",
        note: "Let me review again",
      });
      await request("disputes/accept", r, { entryId: first }, 409);
      await request("disputes/accept", a, { entryId: await latest() });
      await request("approve", r, {});
      assert.equal((await earnings()).approved, 250);
      await request("disputes", a, {
        proposal: "resume",
        note: "Confirm the amount",
      });
      await request("settle", r, {}, 409);
      await request("disputes/accept", r, { entryId: await latest() });
    },
  );
  await t.test(
    "one receipt, settlement race safety and two-way reviews",
    async () => {
      const feedback = { rating: 5, comment: "Clear communication" };
      await request("reviews", a, feedback, 409);
      const results = await Promise.all(
        [1, 2].map(async () =>
          fetch(base + g + "/settle", {
            method: "POST",
            headers: { Authorization: "Bearer " + r.token },
          }).then((res) => res.status),
        ),
      );
      assert.deepEqual(results.sort(), [200, 409]);
      const after = await earnings();
      assert.equal(after.paid, before.paid + 250);
      assert.equal(after.remaining, 0);
      assert.equal(
        after.items.find((i) => "gigs/" + i._id === g).receipt.rupees,
        250,
      );
      await request("reviews", b, feedback, 409);
      await request("reviews", a, feedback);
      await request("reviews", a, feedback, 409);
      await request("reviews", r, { rating: 4, comment: "Timely delivery" });
      assert.equal((await delivery()).reviews.length, 2);
      const trust = await request("trust", a);
      assert.equal(trust.rating, 5);
      assert.equal(trust.reviews, 1);
      assert.ok(trust.paid >= 2);
      assert.ok(trust.responses >= 2);
      assert.equal(trust.verified, false);
      assert.deepEqual((await call("me/passport", a)).demoReviews, {
        count: 1,
        average: 4,
      });
      await request(
        "disputes",
        a,
        { proposal: "resume", note: "Too late" },
        409,
      );
    },
  );
  await t.test(
    "mutual cancellation closes unpaid work without credit",
    async () => {
      const task = await post({
        mode: "instant",
        skills: ["canva"],
        minutes: 10,
      });
      const paid = (await earnings()).paid;
      await call(task + "/claim", a, {});
      await call(task + "/disputes", r, {
        proposal: "cancel",
        note: "Event postponed",
      });
      const entryId = (await call(task + "/delivery", a)).disputes[0].entries[0]
        ._id;
      const result = await call(task + "/disputes/accept", a, { entryId });
      assert.equal(result.payment, "demo_cancelled");
      await call(task + "/settle", r, {}, 409);
      assert.equal((await earnings()).paid, paid);
    },
  );
}
