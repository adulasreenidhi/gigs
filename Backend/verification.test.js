import assert from "node:assert/strict";
import sharp from "sharp";
export async function verifyFlow(t, call, base, learner, r, x, admin) {
  const start = (u, phone, status = 200) =>
    call("verification/mobile/start", u, { phone, consent: true }, status);
  const confirm = (u, phone, code, status = 200) =>
    call("verification/mobile/confirm", u, { phone, code }, status);
  const id = "verification/student-card";
  const raw = (path, u, body) =>
    fetch(base + path, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + u.token,
        "Content-Type": "image/png",
        "X-Card-Consent": "true",
      },
      body,
    });
  const image = await sharp({
    create: { width: 480, height: 300, channels: 3, background: "#faf8f2" },
  })
    .png()
    .toBuffer();
  await t.test(
    "public demo verification requires the explicit Render prototype opt-in",
    async () => {
      const { demoAllowed } = await import("./app/mobile.js");
      const keys = [
        "ALLOW_PUBLIC_DEMO_VERIFICATION",
        "DEMO_PAYMENTS",
        "HOST",
        "NODE_ENV",
        "RENDER",
      ];
      const saved = Object.fromEntries(
        keys.map((key) => [key, process.env[key]]),
      );
      try {
        Object.assign(process.env, {
          ALLOW_PUBLIC_DEMO_VERIFICATION: "false",
          DEMO_PAYMENTS: "true",
          HOST: "0.0.0.0",
          NODE_ENV: "production",
          RENDER: "true",
        });
        assert.equal(demoAllowed("203.0.113.10"), false);
        process.env.ALLOW_PUBLIC_DEMO_VERIFICATION = "true";
        assert.equal(demoAllowed("203.0.113.10"), true);
        process.env.DEMO_PAYMENTS = "false";
        assert.equal(demoAllowed("203.0.113.10"), false);
        process.env.DEMO_PAYMENTS = "true";
        process.env.HOST = "127.0.0.1";
        assert.equal(demoAllowed("127.0.0.1"), true);
      } finally {
        for (const key of keys) {
          if (saved[key] === undefined) delete process.env[key];
          else process.env[key] = saved[key];
        }
      }
    },
  );
  await t.test(
    "phone ownership, expiry limits, duplicate numbers and demo separation",
    async () => {
      const phone = "9000000001";
      await call(
        "admin/users/" + r.id + "/verify",
        admin,
        { status: "verified", reason: "Checks complete" },
        409,
      );
      assert.equal((await raw(id, learner, image)).status, 409);
      const { demoCode } = await start(r, phone);
      await start(r, phone, 429);
      await confirm(r, phone, "000000", 400);
      await confirm(r, "+91" + phone, demoCode);
      await confirm(r, phone, demoCode, 409);
      const duplicate = await start(x, phone);
      await confirm(x, phone, duplicate.demoCode, 409);
      const studentPhone = "9000000002";
      const student = await start(learner, studentPhone);
      await confirm(learner, studentPhone, student.demoCode);
      assert.equal((await call("verification", learner)).mobileVerified, false);
    },
  );
  await t.test(
    "private ID card review, consent, withdrawal, expiry and badge",
    async () => {
      const { CardFile } = await import("./app/db.js");
      assert.equal((await raw(id, learner, Buffer.from("bad"))).status, 415);
      assert.equal((await raw(id, r, image)).status, 403);
      assert.equal((await raw(id, learner, image)).status, 201);
      await call(id, learner, undefined, 200, "DELETE");
      assert.equal(await CardFile.countDocuments(), 0);
      assert.equal((await raw(id, learner, image)).status, 201);
      const [item] = await call("admin/student-cards", admin);
      const path = "admin/student-cards/" + item.requestId;
      const decision = {
        status: "verified",
        reason: "Matches current term",
        institution: "Fictional College",
        studentNumber: "ABC-123",
        validUntil: "2099-02-28",
      };
      await call(path + "/decision", admin, decision, 409);
      assert.equal((await raw(path + "/image", r)).status, 403);
      const view = await raw(path + "/image", admin);
      assert.equal(view.status, 200);
      const bytes = Buffer.from(await view.arrayBuffer());
      assert.equal((await sharp(bytes).metadata()).format, "jpeg");
      assert.notDeepEqual(
        (await CardFile.findById(item.requestId)).encrypted,
        bytes,
      );
      await call(
        path + "/decision",
        admin,
        { ...decision, validUntil: "2001-01-01" },
        400,
      );
      await call(path + "/decision", admin, decision);
      assert.equal(await CardFile.countDocuments(), 0);
      assert.equal((await raw(path + "/image", admin)).status, 404);
      const card = await call("me/card", learner);
      assert.equal(card.verification.verified, false);
      assert.equal(card.verification.demoVerified, true);
      assert.equal((await call("me", learner)).cardReview, undefined);
    },
  );
  await t.test(
    "limits guesses, expires challenges and gates work in SMS mode without sending messages",
    async () => {
      const { MobileChallenge } = await import("./app/db.js");
      const { twilio, badge } = await import("./app/mobile.js");
      const phone = "9000000003";
      const u = await call(
        "auth/register",
        null,
        {
          name: "Test",
          role: "student",
          email: "sms@example.test",
          password: "test-only-pass",
        },
        201,
      );
      const first = await start(u, phone);
      for (let i = 0; i < 5; i++) await confirm(u, phone, "000000", 400);
      await confirm(u, phone, first.demoCode, 400);
      await MobileChallenge.deleteOne({ user: u.id });
      const next = await start(u, phone);
      await MobileChallenge.updateOne(
        { user: u.id },
        { $set: { expiresAt: new Date(0) } },
      );
      await confirm(u, phone, next.demoCode, 400);
      process.env.MOBILE_PROVIDER = "twilio";
      try {
        await call("gigs", r, {}, 403);
        const credentials = {
          TWILIO_ACCOUNT_SID: "test",
          TWILIO_AUTH_TOKEN: "test",
          TWILIO_VERIFY_SERVICE_SID: "VA" + "a".repeat(32),
        };
        const saved = { ...process.env };
        try {
          Object.assign(process.env, credentials);
          const verification = await twilio(
            "VerificationCheck",
            { VerificationSid: "VEtest", Code: "123456" },
            async (endpoint, options) => {
              assert.equal(options.body.get("VerificationSid"), "VEtest");
              assert.ok(endpoint.endsWith("/VerificationCheck"));
              return Response.json({ status: "approved" });
            },
          );
          assert.equal(verification.status, "approved");
          assert.equal(
            badge({
              role: "student",
              studentUntil: new Date(0),
              mobileMode: "twilio",
            }).verified,
            false,
          );
        } finally {
          for (const k of Object.keys(credentials)) {
            if (saved[k] === undefined) delete process.env[k];
            else process.env[k] = saved[k];
          }
        }
      } finally {
        process.env.MOBILE_PROVIDER = "demo";
      }
    },
  );
}
