import assert from "node:assert/strict";
export async function phase2(t, call, a, b, r, x, g) {
  const actions = (user) => call("me/actions", user);
  const see = (user) => call(g + "/applicants/" + a.id + "/passport", user);
  await t.test(
    "discovery suggests web design, preserves portfolio and separates demo work",
    async () => {
      const result = await call("skills/discover", a, {
        activity: "I design websites for friends",
        tools: "Figma",
      });
      assert.equal(result.suggestions[0].skill, "web design");
      const profile = { skills: ["web design", "canva"], minutes: 60 };
      await call(
        "me/profile",
        a,
        {
          ...profile,
          portfolio: [
            {
              title: "Menu",
              url: "https://example.com/menu",
              explanation: "Mobile design",
            },
          ],
        },
        200,
        "PUT",
      );
      await call("me/profile", a, profile, 200, "PUT");
      const passport = await call("me/passport", a);
      assert.equal(passport.portfolio.length, 1);
      assert.equal(passport.approvedDemoGigsBySkill[0].count, 1);
      await call("skills/discover", r, { activity: "test" }, 403);
    },
  );
  await t.test(
    "revision order, owner boundaries and revocable practice sharing",
    async () => {
      const task = await call("challenges", a, { skill: "figma" });
      const path = "challenges/" + task._id;
      assert.equal(task.change, undefined);
      assert.equal((await actions(a)).practice[0].action, "original");
      const sample = {
        tools: "Figma",
        url: "https://example.com/one",
        explanation: "I made the menu easier to read on phones.",
      };
      await call(path + "/revision", a, sample, 409);
      await call(path + "/original", b, sample, 409);
      await call(path + "/sharing", a, { shared: true }, 404, "PUT");
      assert.ok((await call(path + "/original", a, sample)).change);
      await call(path + "/original", a, sample, 409);
      assert.equal((await actions(a)).practice[0].action, "revision");
      await call(path + "/revision", a, sample, 400);
      await call(path + "/revision", a, {
        ...sample,
        url: "https://example.com/two",
        explanation: "I updated the layout for the new requirements.",
      });
      assert.equal((await actions(a)).practice.length, 0);
      assert.equal((await see(r)).practice.length, 0);
      await call(path + "/sharing", a, { shared: true }, 200, "PUT");
      assert.equal((await see(r)).practice[0].status, "submitted_unreviewed");
      await call(g + "/applicants/" + a.id + "/passport", x, undefined, 404);
      await call(path + "/sharing", a, { shared: false }, 200, "PUT");
      assert.equal((await see(r)).practice.length, 0);
    },
  );
  const need = {
    area: "Campus",
    skill: "web design",
    observation: "We need an online menu",
    active: true,
  };
  const create = (owner, active = true) =>
    call("radar/needs", owner, { ...need, active }, 200, "PUT");
  const terms = { deliverable: "a menu mockup", rupees: 500, minutes: 50 };
  const pitch = {
    ...terms,
    message: "Can I design a menu?",
    criteria: ["Mobile layout"],
  };
  await t.test(
    "opt-in radar, private draft, one pitch and assignment on acceptance",
    async () => {
      const n = await create(r);
      assert.equal((await call("radar?area=campus", a)).length, 1);
      assert.equal((await actions(a)).leads.length, 1);
      assert.equal((await call("radar", b)).length, 0);
      const path = "radar/" + n._id + "/pitch";
      assert.equal(
        (await call("radar/draft", a, { ...terms, company: "Cafe" })).sent,
        false,
      );
      await call(path, b, pitch, 404);
      const p = await call(path, a, pitch, 201);
      await call(path, a, pitch, 409);
      assert.equal((await actions(a)).leads.length, 0);
      assert.equal((await actions(r)).work[0].action, "review_pitch");
      const url = "pitches/" + p.id;
      await call(url + "/accept", x, {}, 409);
      await call("gigs/" + p.id, b, undefined, 404);
      await call(
        "gigs/" + p.id + "/submit",
        a,
        { url: "https://example.com/work", note: "Work" },
        409,
      );
      assert.equal((await call(url + "/accept", r, {})).stage, "assigned");
      await call(url + "/decline", r, {}, 409);
      assert.ok(
        (await actions(a)).work.some(
          (w) => w._id === p.id && w.action === "accept_terms",
        ),
      );
      assert.equal((await call("earnings", a)).paid, 500);
    },
  );
  await t.test(
    "closed needs, withdrawn pitches and declined pitches",
    async () => {
      const n = await create(x, false);
      const path = "radar/" + n._id + "/pitch";
      await call(path, a, pitch, 404);
      await create(x);
      const p = await call(path, a, pitch, 201);
      await call("pitches/" + p.id + "/withdraw", a, {});
      await call("pitches/" + p.id + "/accept", x, {}, 409);
      await call(
        "me/profile",
        b,
        { skills: ["web design"], minutes: 60 },
        200,
        "PUT",
      );
      const q = await call(path, b, pitch, 201);
      await call("pitches/" + q.id + "/decline", x, {});
      assert.equal((await call("gigs/" + q.id, b)).status, "declined");
    },
  );
}
