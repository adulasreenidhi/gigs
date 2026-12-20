import assert from "node:assert/strict";
export async function phase3(t, call, a, b, r, x, post) {
  const { publicPlaces } = await import("./app/nearby.js");
  const { propose } = await import("./app/plans.js");
  await t.test(
    "partial skills, proof tie breaks, instant gating and applicant ordering",
    async () => {
      const exact = await post({ skills: ["canva"] });
      const other = await post({ skills: ["web design"] });
      const partial = await post({ skills: ["figma"] });
      const blocked = await post({ skills: ["figma"], mode: "instant" });
      const gigs = await call("gigs?matched=true", a);
      const index = (path) => gigs.findIndex((g) => "gigs/" + g._id === path);
      assert.ok(index(exact) >= 0 && index(exact) < index(other));
      assert.ok(index(partial) > index(other));
      assert.equal(index(blocked), -1);
      assert.equal(gigs[index(partial)].match.score, 60);
      assert.deepEqual(
        (await call(partial, a)).match,
        gigs[index(partial)].match,
      );
      await call(
        "me/profile",
        b,
        { skills: ["canva", "web design"], minutes: 60 },
        200,
        "PUT",
      );
      await call(exact + "/apply", b, {});
      await call(exact + "/apply", a, {});
      assert.equal((await call(exact + "/applicants", r))[0].student, a.id);
    },
  );
  const data = {
    budget: 1501,
    brief: "Design a mobile website, a poster and three captions",
    useAI: true,
  };
  await t.test(
    "editable drafts, exact budget, ownership and retry-safe batch publishing",
    async () => {
      await call("plans", a, data, 403);
      const draft = await call("plans", r, data, 201);
      assert.equal(draft.source, "local_fallback");
      assert.equal(draft.tasks.length, 3);
      assert.equal(
        draft.tasks.reduce((n, g) => n + g.rupees, 0),
        1501,
      );
      const url = "plans/" + draft._id + "/publish";
      const body = { confirm: true, tasks: draft.tasks };
      await call(url, x, body, 404);
      await call(url, r, { ...body, confirm: false }, 400);
      body.tasks[0].rupees++;
      await call(url, r, body, 400);
      body.tasks[1].rupees--;
      body.tasks[0].title = "Design a menu landing page";
      const first = await call(url, r, body);
      assert.equal(first.gigs.length, 3);
      assert.equal(
        (await call("gigs/" + first.gigs[0], r)).title,
        body.tasks[0].title,
      );
      assert.deepEqual(await call(url, r, body), first);
      body.tasks[0].title = "Unexpected edit";
      await call(url, r, body, 409);
    },
  );
  await t.test(
    "geospatial opt-in search, radius, redaction and keyless fallback",
    async () => {
      const need = {
        skill: "canva",
        observation: "Cafe poster",
        area: "central",
        active: true,
        location: { lat: 17.385, lng: 78.4867 },
      };
      await call("radar/needs", r, need, 200, "PUT");
      const query = { lat: 17.3865, lng: 78.4867, radiusMeters: 500 };
      const nearby = (body) => call("radar/nearby", a, { ...query, ...body });
      const found = await nearby({});
      assert.equal(found.external.status, "off");
      assert.equal(found.opportunities.length, 1);
      assert.equal(found.opportunities[0].location, undefined);
      assert.equal(found.opportunities[0].canPitch, true);
      assert.equal(found.opportunities[0].distanceMeters, 150);
      assert.equal(
        (await nearby({ radiusMeters: 100 })).opportunities.length,
        0,
      );
      assert.equal(
        (await nearby({ includeGoogle: true })).external.status,
        "not_configured",
      );
      await call("radar/nearby", a, { ...query, lat: 100 }, 400);
      await call("radar/needs", r, { ...need, location: null }, 200, "PUT");
      assert.equal((await nearby({})).opportunities.length, 0);
    },
  );
  await t.test(
    "mock provider contracts, no inferred needs and invalid AI budget fallback",
    async () => {
      const query = {
        lat: 17,
        lng: 78,
        radiusMeters: 200,
        category: "cafe",
        includeGoogle: true,
      };
      const result = await publicPlaces(query, "fake", async (url, args) => {
        assert.equal(
          JSON.parse(args.body).locationRestriction.circle.radius,
          200,
        );
        return Response.json({
          places: [{ displayName: { text: "Example" } }],
        });
      });
      assert.equal(result.places[0].canPitch, false);
      assert.equal(result.places[0].confirmedNeed, false);
      assert.equal(
        (
          await publicPlaces(query, "fake", async () => {
            throw Error();
          })
        ).status,
        "unavailable",
      );
      const { z } = await import("zod");
      const posting = z
        .object({ title: z.string(), rupees: z.number() })
        .passthrough();
      const client = (amount) => ({
        responses: {
          parse: async () => ({
            output_parsed: { tasks: [{ title: "Example", rupees: amount }] },
          }),
        },
      });
      assert.equal(
        (await propose(data, posting, client(1501))).source,
        "openai",
      );
      assert.equal(
        (await propose(data, posting, client(2000))).source,
        "local_fallback",
      );
    },
  );
}
