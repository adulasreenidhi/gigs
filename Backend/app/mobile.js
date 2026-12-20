import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { MobileChallenge, User } from "./db.js";
const env = process.env;
export function key() {
  if (!/^[0-9a-f]{64}$/i.test(env.VERIFICATION_KEY ?? ""))
    throw Error("Invalid verification key");
  return Buffer.from(env.VERIFICATION_KEY, "hex");
}
export function fingerprint(scope, value) {
  return createHmac("sha256", key())
    .update(scope + "\0" + value)
    .digest("hex");
}
export function badge(user) {
  const student = user.role === "student";
  const reviewed = student
    ? new Date(user.studentUntil).getTime() > Date.now()
    : user.business?.status === "verified";
  const active = reviewed && !user.suspended;
  return {
    verified: Boolean(active && user.mobileMode === "twilio"),
    demoVerified: Boolean(active && user.mobileMode === "demo"),
    mobileVerified: user.mobileMode === "twilio",
    reviewed: Boolean(reviewed),
  };
}
export async function twilio(endpoint, data, request = fetch) {
  const {
    TWILIO_ACCOUNT_SID: account,
    TWILIO_AUTH_TOKEN: token,
    TWILIO_VERIFY_SERVICE_SID: service,
  } = env;
  if (!account || !token || !/^VA[a-f0-9]{32}$/i.test(service ?? ""))
    throw Error("SMS not configured");
  const result = await request(
    "https://verify.twilio.com/v2/Services/" + service + "/" + endpoint,
    {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: {
        Authorization:
          "Basic " + Buffer.from(account + ":" + token).toString("base64"),
      },
      body: new URLSearchParams(data),
    },
  );
  if (endpoint === "VerificationCheck" && result.status === 404)
    return { status: "expired" };
  if (!result.ok) throw Error("SMS unavailable");
  return result.json();
}
export function demoAllowed(ip) {
  const local =
    env.HOST === "127.0.0.1" &&
    env.DEMO_PAYMENTS === "true" &&
    ["127.0.0.1", "::ffff:127.0.0.1"].includes(ip);
  const publicPrototype =
    env.ALLOW_PUBLIC_DEMO_VERIFICATION === "true" &&
    env.NODE_ENV === "production" &&
    env.RENDER === "true" &&
    env.HOST === "0.0.0.0" &&
    env.DEMO_PAYMENTS === "true";
  return local || publicPrototype;
}
function mobile(req, res, next) {
  if (!["student", "recruiter"].includes(req.user.role))
    return res.sendStatus(403);
  const mode = env.MOBILE_PROVIDER;
  if (mode === "demo" && !demoAllowed(req.ip))
    return res.sendStatus(403);
  if (
    !["demo", "twilio"].includes(mode) ||
    !/^[a-f0-9]{64}$/i.test(env.VERIFICATION_KEY ?? "")
  )
    return res
      .status(503)
      .json({ error: "Mobile verification is not configured" });
  if (req.user.mobileMode === "twilio" || req.user.mobileMode === mode)
    return res
      .status(409)
      .json({ error: "This account already completed the mobile step" });
  const number = z
    .string()
    .max(25)
    .transform((s) => s.replace(/[ ()-]/g, ""))
    .pipe(z.string().regex(/^(?:\+91)?[6-9]\d{9}$/))
    .parse(req.body?.phone);
  req.mobile = {
    mode,
    phone: "+91" + number.slice(-10),
    target: fingerprint("phone", mode + number.slice(-10)),
  };
  next();
}
export function mobileRoutes(api, limit) {
  const perUser = (n) =>
    limit(n, { keyGenerator: (req) => req.user.id, windowMs: 600000 });
  api.post(
    "/verification/mobile/start",
    mobile,
    perUser(4),
    limit(4, { keyGenerator: (req) => req.mobile.target, windowMs: 600000 }),
    async (req, res) => {
      const { mode, phone, target } = req.mobile;
      if (req.body?.consent !== true)
        return res.status(400).json({ error: "Confirm SMS consent first" });
      const now = Date.now();
      const code = String(randomInt(100000, 1000000));
      const user = req.user.id;
      let challenge;
      try {
        challenge = await MobileChallenge.findOneAndUpdate(
          { user, sentAt: { $lte: new Date(now - 60000) } },
          {
            $set: {
              user,
              target,
              mode,
              secret: fingerprint(user, code),
              sentAt: new Date(now),
              expiresAt: new Date(now + 300000),
              remaining: 5,
            },
            $unset: { sid: 1 },
          },
          { upsert: true, returnDocument: "after" },
        );
      } catch (e) {
        if (e.code === 11000)
          return res
            .status(429)
            .json({ error: "Wait 60 seconds before another code" });
        throw e;
      }
      if (mode === "twilio") {
        try {
          const result = await twilio("Verifications", {
            To: phone,
            Channel: "sms",
          });
          if (!result.sid || result.status !== "pending") throw Error();
          await MobileChallenge.updateOne(
            { _id: challenge._id, secret: challenge.secret },
            { $set: { sid: result.sid } },
          );
        } catch {
          return res
            .status(503)
            .json({
              error:
                "Could not send SMS. Check provider configuration or retry later.",
            });
        }
      }
      res.json({
        mode,
        expiresAt: challenge.expiresAt,
        ...(mode === "demo" ? { demoCode: code } : {}),
      });
    },
  );
  api.post(
    "/verification/mobile/confirm",
    mobile,
    perUser(15),
    async (req, res) => {
      const { mode, phone, target } = req.mobile;
      const code = z
        .string()
        .regex(/^\d{6}$/)
        .parse(req.body?.code);
      const user = req.user.id;
      const row = await MobileChallenge.findOneAndUpdate(
        {
          user,
          target,
          mode,
          remaining: { $gt: 0 },
          expiresAt: { $gt: new Date() },
        },
        { $inc: { remaining: -1 } },
        { returnDocument: "after" },
      );
      const invalid = () =>
        res.status(400).json({ error: "Invalid or expired code" });
      if (!row) return invalid();
      if (mode === "demo") {
        if (
          !timingSafeEqual(
            Buffer.from(row.secret, "hex"),
            Buffer.from(fingerprint(user, code), "hex"),
          )
        )
          return invalid();
      } else {
        if (!row.sid) return invalid();
        try {
          const check = await twilio("VerificationCheck", {
            VerificationSid: row.sid,
            Code: code,
          });
          if (
            check.status !== "approved" ||
            check.to !== phone ||
            check.sid !== row.sid
          )
            return invalid();
        } catch {
          return res.status(503).json({ error: "SMS check unavailable" });
        }
      }
      const consumed = await MobileChallenge.deleteOne({
        _id: row._id,
        secret: row.secret,
        expiresAt: { $gt: new Date() },
      });
      if (!consumed.deletedCount) return invalid();
      try {
        const result = await User.updateOne(
          { _id: user, mobileMode: req.user.mobileMode ?? { $exists: false } },
          {
            $set: {
              mobileMode: mode,
              phoneKey: target,
              phoneSuffix: phone.slice(-4),
              ...(req.user.mobileMode === "demo" && req.user.business?.status
                ? { "business.status": "pending" }
                : {}),
            },
            ...(req.user.mobileMode === "demo"
              ? { $unset: { studentUntil: 1, studentKey: 1, cardReview: 1 } }
              : {}),
            $push: {
              audit: { action: "mobile_" + mode, actor: user, at: new Date() },
            },
          },
        );
        if (!result.modifiedCount) return res.sendStatus(409);
      } catch (e) {
        if (e.code === 11000)
          return res.status(409).json({ error: "Number already linked" });
        throw e;
      }
      res.json({
        mode,
        mobileVerified: mode === "twilio",
        demo: mode === "demo",
      });
    },
  );
}
