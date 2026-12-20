import assert from "node:assert/strict";
import { verifyFlow } from "./verification.test.js";
export async function advanced(t, call, signup, r, x, post, data, base) {
  const learner = await signup("Maya");
  const put = (path, user, body, status = 200) =>
    call(path, user, body, status, "PUT");
  await t.test(
    "zero-skill onboarding follows active offers and compatible devices",
    async () => {
      await put("me/profile", learner, {
        skills: [],
        device: "phone",
        minutes: 30,
        interests: ["photography"],
      });
      await post({ skills: ["photography"], rupees: 200, beginner: true });
      await post({ skills: ["photography"], rupees: 300, beginner: true });
      await post({ skills: ["blender"], device: "computer" });
      const market = (await call("skills/demand", learner)).market;
      const offer = market.find((o) => o.skill === "photography");
      assert.equal(offer.active, 2);
      assert.equal(offer.beginner, 2);
      assert.equal(offer.median, 250);
      assert.equal(
        market.find((o) => o.skill === "blender"),
        undefined,
      );
      await put("me/learning", learner, { skill: "photography" });
      await put("me/learning", learner, { skill: "photography", done: [0, 1] });
      assert.deepEqual((await call("me", learner)).skills, []);
    },
  );
  const { githubSample, evaluate, defenceQuestions } =
    await import("./app/proof-ai.js");
  const { makeCard } = await import("./app/ratings.js");
  const proof = {
    kind: "portfolio",
    title: "Campus gallery",
    url: "https://example.org/gallery",
    skill: "photography",
    contribution: "I composed the photos in the gallery.",
  };
  const answers = [
    "I set the exposure for each photograph.",
    "I would export smaller images and lazy load.",
  ];
  let evaluation;
  await t.test(
    "unrated cards, normalized evidence and private project defence",
    async () => {
      assert.equal((await call("me/card", learner)).rating, null);
      assert.equal(
        makeCard({ _id: learner.id, skills: [] }, [
          { scores: { practical: 4, modification: 5 }, skills: ["canva"] },
        ]).rating,
        4.4,
      );
      evaluation = await call("evaluations", learner, proof, 201);
      await call("evaluations", learner, proof, 409);
      const result = await call(
        "evaluations/" + evaluation._id + "/defend",
        learner,
        { answers },
      );
      assert.equal(result.status, "pending");
      await call(
        "evaluations/" + evaluation._id + "/defend",
        learner,
        { answers },
        409,
      );
    },
  );
  await t.test(
    "GitHub reads only selected files, rejects foreign hosts and handles unavailable AI",
    async () => {
      await assert.rejects(
        githubSample("https://example.org/me/repo", ["app.js"]),
      );
      const sample = await githubSample(
        "https://github.com/example/demo",
        ["src/app.js"],
        async (url) => {
          assert.ok(
            url.startsWith("https://api.github.com/repos/example/demo/"),
          );
          return Response.json(
            url.endsWith("HEAD")
              ? { sha: "a".repeat(40) }
              : { type: "file", encoding: "base64", size: 2, content: "QUI=" },
          );
        },
      );
      assert.equal(sample.files[0].text, "AB");
      assert.equal(await evaluate({}, answers, null), null);
      process.env.AI_ASSESSMENT_ENABLED = "true";
      const questions = [
        "What happens when the list is empty?",
        "How would you add a filter?",
      ];
      assert.deepEqual(
        await defenceQuestions({ github: sample }, "react", {
          responses: { parse: async () => ({ output_parsed: { questions } }) },
        }),
        questions,
      );
      const fake = (quality) => ({
        responses: {
          parse: async () => ({
            output_parsed: {
              quality,
              understanding: 4,
              adaptation: 3,
              sufficient: true,
              feedback: "Good use of composition.",
            },
          }),
        },
      });
      assert.equal(
        (await evaluate({ proof: { github: sample } }, answers, fake(5)))
          .quality,
        5,
      );
      assert.equal(
        await evaluate({ proof: { github: sample } }, answers, fake(6)),
        null,
      );
      process.env.AI_ASSESSMENT_ENABLED = "false";
    },
  );
  const job = await post({ skills: ["photography"] });
  await t.test(
    "opt-in student cards, first chance, private invite and separate paid trial",
    async () => {
      const url = job + "/recommendations?firstChance=true";
      assert.deepEqual(await call(url, r), []);
      await put("me/profile", learner, {
        skills: ["photography"],
        discoverable: true,
        minutes: 60,
      });
      const list = await call(url, r);
      assert.equal(list[0].card.name, "Maya");
      assert.equal(list[0].card.rating, null);
      await call(url, x, undefined, 404);
      await call(job + "/compare", r, { students: [learner.id] });
      await call(job + "/invite", r, { student: learner.id });
      await call(job + "/invite", r, { student: learner.id }, 409);
      const trial = await call(
        job + "/trial",
        r,
        { ...data, skills: ["photography"], student: learner.id, rupees: 100 },
        201,
      );
      assert.notEqual(job, "gigs/" + trial.id);
      assert.equal((await call(job, r)).stage, "open");
      await put("me/business", r, {
        category: "Food",
        city: "Hyderabad",
        contact: "owner@example.com",
      });
    },
  );
  const { execFileSync } = await import("node:child_process");
  const credentials = {
    email: "ops@example.org",
    password: "isolated-test-account",
  };
  await call(
    "auth/register",
    null,
    { ...credentials, name: "Admin", role: "admin" },
    400,
  );
  const output = execFileSync(
    process.execPath,
    ["app/provision.js", credentials.email],
    { encoding: "utf8" },
  );
  credentials.password = output.trim().split(" ").at(-1);
  const admin = await call("auth/login", null, credentials);
  const reason = "Reviewed against the agreed criteria";
  await verifyFlow(t, call, base, learner, r, x, admin);
  await t.test("admin access, moderation and account suspension", async () => {
    await call("admin/users", r, undefined, 403);
    await call("admin/audit", learner, undefined, 403);
    await call("admin/users/" + r.id + "/verify", admin, {
      status: "verified",
      reason,
    });
    const trust = await call(job + "/trust", learner);
    assert.equal(trust.verified, false);
    assert.equal(trust.demoVerified, true);
    await call(job + "/report", learner, { reason });
    await put("admin/" + job + "/status", admin, { hidden: true, reason });
    await call(job + "/apply", learner, {}, 409);
    await put("admin/" + job + "/status", admin, { hidden: false, reason });
    await put("admin/users/" + x.id + "/status", admin, {
      suspended: true,
      reason,
    });
    await call("me", x, undefined, 403);
    await put("admin/users/" + x.id + "/status", admin, {
      suspended: false,
      reason,
    });
    await call("me", x);
  });
  await t.test(
    "grading, sharing, appeals and history protect private answers",
    async () => {
      const path = "evaluations/" + evaluation._id;
      const rubric = {
        quality: 4,
        understanding: 4,
        adaptation: 4,
        feedback: reason,
        reason,
      };
      await call("admin/" + path + "/grade", r, rubric, 403);
      await call("admin/" + path + "/grade", admin, rubric);
      assert.equal((await call("me/card", learner)).rating, 4);
      assert.equal(
        (await call(job + "/recommendations", r))[0].card.rating,
        null,
      );
      await put(path + "/sharing", learner, { shared: true });
      const result = (await call(job + "/recommendations", r))[0];
      assert.equal(result.card.rating, 4);
      assert.ok(!JSON.stringify(result).includes(answers[0]));
      await call(path + "/appeal", learner, { reason });
      await call("admin/" + path + "/grade", admin, { ...rubric, quality: 5 });
      const history = await call("me/rating-history", learner);
      assert.equal(history.length, 3);
      assert.equal(history[1].after, null);
      assert.equal(history[0].after, (await call("me/card", learner)).rating);
      assert.ok((await call("me/card", learner)).rating > 4);
    },
  );
  await t.test(
    "escalation freezes decisions, admin arbitration and metrics",
    async () => {
      await call(job + "/apply", learner, {});
      await call(job + "/select", r, { studentId: learner.id });
      await call(job + "/disputes", learner, {
        proposal: "cancel",
        note: reason,
      });
      await call(job + "/disputes/escalate", r, { reason });
      await call(
        job + "/disputes/respond",
        learner,
        { proposal: "resume", note: reason },
        409,
      );
      const resolve = "admin/disputes/" + job.split("/")[1] + "/resolve";
      await call(resolve, admin, { outcome: "approve", reason }, 409);
      await call(resolve, admin, { outcome: "cancel", reason });
      const analytics = await call("admin/analytics", admin);
      assert.equal(analytics.earnings.first500, 1);
      assert.ok((await call("admin/audit", admin)).length >= 8);
    },
  );
  await t.test(
    "custom learning path, hidden change requests and weekly grading",
    async () => {
      const steps = [
        "Learn exposure",
        "Set lighting",
        "Shoot",
        "Review",
        "Publish",
      ];
      await put("admin/templates", admin, {
        skill: "photography",
        task: "Shoot a sample product",
        changes: ["Use natural light", "Change background"],
        steps,
        minutes: 120,
        offer: "A product shot",
        reason,
      });
      const listing = (await call("skills/demand", learner)).market.find(
        (m) => m.skill === "photography",
      );
      assert.deepEqual(listing.plan.steps, steps);
      const attempt = await call("challenges", learner, {
        skill: "photography",
      });
      assert.equal(attempt.changes, undefined);
      const original = {
        url: "https://example.org/one",
        tools: "Camera",
        explanation: answers[0],
      };
      const path = "challenges/" + attempt._id;
      const change = await call(path + "/original", learner, original);
      assert.ok(change.change);
      await call(path + "/revision", learner, {
        ...original,
        explanation: answers[1],
      });
      const weekly = await call("weekly", learner);
      const entry = await call(
        "weekly",
        learner,
        {
          week: weekly.week,
          skill: weekly.skill,
          url: original.url,
          explanation: answers[1],
        },
        201,
      );
      for (const [kind, id] of [
        ["challenge", attempt._id],
        ["weekly", entry._id],
      ]) {
        const e = await call("evaluations", learner, { kind, id }, 201);
        await call("evaluations/" + e._id + "/defend", learner, { answers });
        await call("admin/evaluations/" + e._id + "/grade", admin, {
          quality: 4,
          understanding: 4,
          adaptation: 5,
          feedback: reason,
          reason,
        });
      }
      const card = await call("me/card", learner);
      assert.equal(card.components.modification, 5);
      assert.equal(card.components.weekly, 4.2);
    },
  );
}
