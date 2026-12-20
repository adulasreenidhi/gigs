import assert from "node:assert/strict";
export async function phase5(t, call, a, b, r, x, g, post, data) {
  const put = (path, user, body, status = 200) =>
    call(path, user, body, status, "PUT");
  const remove = (path, user) => call(path, user, undefined, 200, "DELETE");
  await t.test(
    "service terms, invite privacy and notification ownership",
    async () => {
      const listing = await call("services", a, data, 201);
      const path = "services/" + listing._id;
      await put(path, b, data, 404);
      assert.equal((await call("services?skill=canva", r))[0].name, "Priya");
      const book = () =>
        call(path + "/book", r, { note: "Saturday design", rupees: 1 }, 201);
      const offer = await book();
      assert.equal(
        (await call("gigs/" + offer.id + "/trust", a)).company,
        "Cafe",
      );
      assert.ok(
        (await call("notifications", b)).items.some(
          (n) => n.kind === "not_selected" && "gigs/" + n.gigId === g,
        ),
      );
      await call(path + "/book", r, { note: "Duplicate" }, 409);
      const route = "invitations/" + offer.id;
      await call(route + "/accept", b, {}, 409);
      await call("gigs/" + offer.id, b, undefined, 404);
      assert.equal((await call("invitations", a))[0].rupees, 500);
      const alert = (await call("notifications", a)).items.find(
        (i) => i.gigId === offer.id,
      );
      assert.equal(alert.kind, "invited");
      await put("notifications/" + alert._id + "/read", b, {}, 404);
      await put("notifications/" + alert._id + "/read", a, {});
      assert.ok(
        (await call("notifications", a)).items.find((i) => i._id === alert._id)
          .readAt,
      );
      await call(route + "/accept", a, {});
      await call(route + "/accept", a, {}, 409);
      const gig = await call("gigs/" + offer.id, a);
      assert.equal(gig.requiresAcceptance, true);
      assert.equal(gig.alerts, undefined);
      await put(path, a, { ...data, active: false });
      await call(path + "/book", r, { note: "Paused" }, 404);
    },
  );
  await t.test(
    "rehires require a paid relationship, saved talent stays private",
    async () => {
      await call(g + "/rehire", x, data, 404);
      const offer = await call(g + "/rehire", r, data, 201);
      await call("invitations/" + offer.id + "/decline", a, {});
      await put("talent/" + a.id, x, {}, 404);
      await put("talent/" + a.id, r, {});
      assert.equal((await call("talent", r))[0].email, undefined);
      assert.equal((await call("talent", x)).length, 0);
      const task = await call("talent/" + a.id + "/invite", r, data, 201);
      await call("invitations/" + task.id + "/withdraw", r, {});
      await call("invitations/" + task.id + "/accept", a, {}, 409);
      await remove("talent/" + a.id, r);
    },
  );
  await t.test(
    "bookmarks, settled milestones and time-bounded roadmap",
    async () => {
      const { choose, roadmap } = await import("./app/growth.js");
      const example = roadmap(
        [
          { minutes: 35, rupees: 200 },
          { minutes: 45, rupees: 300 },
        ],
        500,
        60,
      );
      assert.equal(example.plan.potential, 300);
      assert.equal(example.laterSessions[0].potential, 200);
      assert.equal(example.uncovered, 0);
      const options = [
        { minutes: 20, rupees: 300 },
        { minutes: 15, rupees: 200 },
        { minutes: 60, rupees: 500 },
      ];
      assert.equal(choose(options, 500, 60).minutes, 35);
      assert.equal(choose(options, 500, 25).potential, 300);
      const task = await post({ mode: "instant", rupees: 250, minutes: 5 });
      const saved = task.replace("gigs/", "saved/");
      await put(saved, a, {});
      await put(saved, a, {});
      assert.equal((await call("saved", a)).length, 1);
      const road = await call("me/roadmap", a);
      assert.equal(road.paid, 750);
      assert.equal(road.next, 1000);
      assert.equal(road.remaining, 250);
      assert.equal(road.plan.minutes, 5);
      assert.equal(road.milestones[0].reached, true);
      await remove(saved, a);
      assert.equal((await call("saved", a)).length, 0);
    },
  );
  await t.test(
    "weekly challenge rotates at Monday IST and accepts one private submission",
    async () => {
      const { weekAt } = await import("./app/growth.js");
      const boundary = Date.parse("2026-12-21T00:00:00+05:30");
      assert.notEqual(weekAt(boundary - 1).theme, weekAt(boundary).theme);
      const { week, skill } = await call("weekly", a);
      const entry = {
        week,
        skill,
        url: "https://example.org/mine",
        explanation: "I used high contrast for legibility.",
      };
      await call("weekly", a, { ...entry, week: "2000-01-01" }, 400);
      await call("weekly", a, entry, 201);
      await call("weekly", a, entry, 409);
      assert.equal((await call("weekly/history", b)).length, 0);
      assert.equal((await call("weekly/history", a)).length, 1);
    },
  );
  await t.test(
    "team plan shares task notes, keeps deliverables and payments private",
    async () => {
      const plan = await call(
        "plans",
        r,
        { brief: "Prepare a poster and captions", budget: 1200 },
        201,
      );
      const { teamId, gigs } = await call("plans/" + plan._id + "/publish", r, {
        confirm: true,
        tasks: plan.tasks,
      });
      const team = "teams/" + teamId;
      await call(team, a, undefined, 404);
      await call(team, x, undefined, 404);
      for (const [i, u] of [a, b].entries()) {
        const path = "gigs/" + gigs[i];
        await call(path + "/apply", u, {});
        await call(path + "/select", r, { studentId: u.id });
      }
      await call(
        team + "/notes",
        a,
        { task: gigs[0], text: "Artwork ready for captions" },
        201,
      );
      const board = await call(team, b);
      assert.equal(board.tasks.length, 2);
      assert.equal(board.notes[0].text, "Artwork ready for captions");
      assert.equal(board.tasks[0].payment, undefined);
      await call("gigs/" + gigs[0] + "/delivery", b, undefined, 404);
    },
  );
}
