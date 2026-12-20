import test from "node:test";
import { advanced } from "./advanced.test.js";
import assert from "node:assert/strict";
import { phase2 } from "./phase2.test.js";
import { phase3 } from "./phase3.test.js";
import { phase4 } from "./phase4.test.js";
import { phase5 } from "./phase5.test.js";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { once } from "node:events";
import { connect } from "./app/db.js";
const origin = "http://localhost:5173";
const deployedOrigin = "https://frontend.example";
Object.assign(process.env, {
  CLIENT_ORIGINS: deployedOrigin,
  JWT_SECRET: randomUUID(),
  OPENAI_API_KEY: "",
  GOOGLE_PLACES_API_KEY: "",
  OPENAI_MODEL: "gpt-4.1-mini",
  DEMO_PAYMENTS: "true",
  HOST: "127.0.0.1",
  MOBILE_PROVIDER: "demo",
  VERIFICATION_KEY: randomUUID().replaceAll("-", "").repeat(2),
  MONGODB_URI:
    "mongodb://127.0.0.1:27028/test_" + randomUUID().replaceAll("-", ""),
});
const { app } = await import("./app/api.js");
test("ACE integration on isolated local MongoDB", async (t) => {
  const dir = mkdtempSync(".mongo-test-");
  const db = spawn("mongod", [
    "--bind_ip",
    "127.0.0.1",
    "--port",
    "27028",
    "--dbpath",
    dir,
  ]);
  t.after(async () => {
    await mongoose.disconnect();
    if (db.exitCode === null && db.pid) {
      const done = once(db, "exit");
      db.kill();
      await done;
    }
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  });
  await new Promise((resolve, reject) => {
    db.once("error", reject);
    db.once("exit", (code) => reject(Error("MongoDB exited " + code)));
    db.stdout.on("data", (chunk) => {
      if (chunk.includes("Waiting for connections")) resolve();
    });
    db.stderr.on("data", (chunk) => console.error(chunk.toString()));
  });
  await connect();
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port + "/api/";
  const health = await fetch(base.replace(/\/api\/$/, "") + "/health");
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { ok: true });
  async function call(
    path,
    user,
    body,
    status = 200,
    method = body ? "POST" : "GET",
  ) {
    const r = await fetch(base + path, {
      method,
      headers: {
        Authorization: "Bearer " + user?.token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    const data = await r.text();
    assert.equal(r.status, status, path + " " + data.slice(0, 120));
    if (data.startsWith("{") || data.startsWith("[")) return JSON.parse(data);
  }
  await t.test("CORS preflight and authentication", async () => {
    for (const o of [origin, deployedOrigin, "https://other.example"]) {
      const r = await fetch(base + "gigs", {
        method: "OPTIONS",
        headers: {
          Origin: o,
          "Access-Control-Request-Method": "POST",
          "Access-Control-Request-Headers": "Authorization",
        },
      });
      assert.equal(
        r.headers.get("access-control-allow-origin"),
        o === "https://other.example" ? null : o,
      );
    }
    await call("me", null, undefined, 401);
  });
  const signup = (name, role = "student") =>
    call(
      "auth/register",
      null,
      {
        name,
        role,
        email: name + "@example.org",
        password: "a-test-only-password",
      },
      201,
    );
  const [a, b, r, x] = await Promise.all([
    signup("Priya"),
    signup("Neha"),
    signup("Cafe", "recruiter"),
    signup("Other", "recruiter"),
  ]);
  const data = {
    title: "Event poster",
    brief: "Design a poster",
    skills: ["Canva"],
    minutes: 45,
    criteria: ["Use the supplied logo"],
    rupees: 500,
    mode: "apply",
  };
  const post = async (fields) =>
    "gigs/" + (await call("gigs", r, { ...data, ...fields }, 201))._id;
  const g = await post({}),
    instant = await post({ mode: "instant" });
  await t.test("eligibility, matching and coach fallback", async () => {
    await call(instant + "/claim", a, {}, 409);
    for (const user of [a, b])
      await call(
        "me/profile",
        user,
        { skills: ["Canva"], minutes: 50 },
        200,
        "PUT",
      );
    assert.equal((await call("gigs?matched=true", a))[0].match.score, 100);
    assert.equal((await call(g + "/coach", a, {})).source, "local");
    await call("gigs", a, data, 403);
  });
  await t.test("simultaneous claims have one winner", async () => {
    const statuses = await Promise.all(
      [a, b].map(
        async (u) =>
          (
            await fetch(base + instant + "/claim", {
              method: "POST",
              headers: { Authorization: "Bearer " + u.token },
            })
          ).status,
      ),
    );
    assert.deepEqual(statuses.sort(), [200, 409]);
  });
  await t.test(
    "applicant privacy, duplicate applications and selection",
    async () => {
      await call(g + "/apply", a, { note: "Ready" });
      await call(g + "/apply", a, {}, 409);
      await call(g + "/apply", b, {});
      await call(g + "/applicants", x, undefined, 404);
      const list = await call(g + "/applicants", r);
      assert.equal(list.length, 2);
      assert.equal(list[0].person.email, undefined);
      await call(g + "/select", r, { studentId: a.id });
      assert.equal((await call(g, b)).status, "not_selected");
    },
  );
  await t.test(
    "submission, revision and demo settlement count once",
    async () => {
      const work = { url: "https://example.org/work", note: "My poster" };
      await call(g + "/submit", b, work, 409);
      await call(g + "/agreement/accept", a, { accept: true });
      await call(g + "/checklist", a, { checked: [0] }, 200, "PUT");
      await call(g + "/submit", a, work);
      await call(g + "/approve", x, {}, 409);
      await call(g + "/revise", r, { note: "Update logo" });
      await call(g + "/checklist", a, { checked: [0] }, 200, "PUT");
      await call(g + "/submit", a, work);
      await call(g + "/approve", r, {});
      assert.equal((await call("earnings", a)).paid, 0);
      await call(g + "/settle", r, {});
      await call(g + "/settle", r, {}, 409);
      assert.equal((await call("earnings", a)).paid, 500);
      assert.equal(
        (await call("work", a)).find(
          (w) => w.title === data.title && w.mode === "apply",
        ).history.length,
        7,
      );
    },
  );
  await phase2(t, call, a, b, r, x, g);
  await t.test(
    "recent work fits a returning student's time and excludes applied gigs",
    async () => {
      const listing = await post({ skills: ["web design"] });
      await post({ skills: ["web design"], minutes: 125 });
      const recent = async () => (await call("me/actions", a)).recentMatches;
      assert.deepEqual(
        (await recent()).map((m) => "gigs/" + m._id),
        [listing],
      );
      await call(listing + "/apply", a, {});
      assert.equal((await recent()).length, 0);
    },
  );
  await phase3(t, call, a, b, r, x, post);
  await phase4(t, call, a, b, r, x, post, base);
  await phase5(t, call, a, b, r, x, g, post, data);
  await advanced(t, call, signup, r, x, post, data, base);
});
