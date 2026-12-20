import express from "express";
import sharp from "sharp";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { z } from "zod";
import { User, CardFile } from "./db.js";
import { str, role } from "./auth.js";
import { key, badge, fingerprint, mobileRoutes } from "./mobile.js";
import { page } from "./discovery.js";

function encrypt(data, owner) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), nonce);
  cipher.setAAD(Buffer.from(owner));
  const body = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), body]);
}
function decrypt(data, owner) {
  const cipher = createDecipheriv("aes-256-gcm", key(), data.subarray(0, 12));
  cipher.setAAD(Buffer.from(owner));
  cipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]);
}
const reviewer = role("admin");
export function verification(api, limit) {
  mobileRoutes(api, limit);
  api.get("/verification", async (req, res) => {
    const u = await User.findById(req.user.id)
      .select("+phoneSuffix +cardReview")
      .lean();
    const review = u.cardReview;
    const expired =
      (review?.status === "pending" && review.expiresAt <= new Date()) ||
      (review?.status === "verified" && u.studentUntil <= new Date());
    res.json({
      ...badge(u),
      provider:
        process.env.MOBILE_PROVIDER === "twilio"
          ? "twilio"
          : process.env.MOBILE_PROVIDER === "demo"
            ? "demo"
            : null,
      mode: u.mobileMode ?? null,
      phoneEnding: u.phoneSuffix,
      validUntil: u.studentUntil,
      status:
        u.role === "student"
          ? expired
            ? "expired"
            : (review?.status ?? "missing")
          : (u.business?.status ?? "missing"),
      reason: review?.reason,
    });
  });
  api.post(
    "/verification/student-card",
    role("student"),
    limit(5, { keyGenerator: (r) => r.user.id, windowMs: 3600000 }),
    express.raw({ type: ["image/jpeg", "image/png"], limit: "4mb" }),
    async (req, res) => {
      const u = req.user;
      if (!u.mobileMode)
        return res
          .status(409)
          .json({ error: "Complete mobile verification first" });
      if (req.get("X-Card-Consent") !== "true")
        return res
          .status(400)
          .json({ error: "Consent required for temporary admin review" });
      if (!Buffer.isBuffer(req.body)) return res.sendStatus(415);
      let clean;
      try {
        const pipeline = sharp(req.body, {
          limitInputPixels: 16000000,
          failOn: "warning",
        });
        const meta = await pipeline.metadata();
        if (
          !["jpeg", "png"].includes(meta.format) ||
          meta.pages > 1 ||
          Math.min(meta.width, meta.height) < 180 ||
          req.get("content-type").split(";")[0].toLowerCase() !==
            "image/" + meta.format
        )
          return res.sendStatus(415);
        clean = await pipeline
          .rotate()
          .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
          .jpeg({ quality: 88 })
          .toBuffer();
      } catch {
        return res.sendStatus(415);
      }
      const expiresAt = new Date(Date.now() + 48 * 3600000);
      const file = await CardFile.create({
        user: u.id,
        encrypted: encrypt(clean, u.id),
        expiresAt,
      });
      const previous = await User.findOneAndUpdate(
        {
          _id: u.id,
          mobileMode: u.mobileMode,
          $and: [
            {
              $or: [
                { studentUntil: { $exists: false } },
                { studentUntil: { $lte: new Date() } },
              ],
            },
            {
              $or: [
                { "cardReview.status": { $ne: "pending" } },
                { "cardReview.expiresAt": { $lte: new Date() } },
              ],
            },
          ],
        },
        {
          $set: {
            cardReview: {
              status: "pending",
              file: file.id,
              expiresAt,
              submitted: new Date(),
            },
          },
        },
      ).select("+cardReview");
      if (!previous) {
        await CardFile.deleteOne({ _id: file._id });
        return res
          .status(409)
          .json({ error: "A pending or valid card already exists" });
      }
      res.status(201).json({ status: "pending", expiresAt });
    },
  );
  api.delete(
    "/verification/student-card",
    role("student"),
    async (req, res) => {
      const old = await User.findOneAndUpdate(
        { _id: req.user.id, "cardReview.status": "pending" },
        { $unset: { cardReview: 1 } },
      ).select("+cardReview");
      if (!old) return res.sendStatus(404);
      await CardFile.deleteOne({ _id: old.cardReview.file });
      res.json({ withdrawn: true });
    },
  );
  api.get("/admin/student-cards", reviewer, async (req, res) => {
    const users = await User.find({
      "cardReview.status": "pending",
      "cardReview.expiresAt": { $gt: new Date() },
      suspended: { $ne: true },
    })
      .select("name mobileMode +cardReview")
      .sort({ "cardReview.submitted": 1 })
      .skip((page(req) - 1) * 12)
      .limit(12)
      .lean();
    res.json(
      users.map((u) => ({
        student: u._id,
        name: u.name,
        mode: u.mobileMode,
        requestId: u.cardReview.file,
        expiresAt: u.cardReview.expiresAt,
      })),
    );
  });
  api.get("/admin/student-cards/:id/image", reviewer, async (req, res) => {
    const file = await CardFile.findOne({
      _id: req.params.id,
      expiresAt: { $gt: new Date() },
    });
    if (!file) return res.sendStatus(404);
    const result = await User.updateOne(
      {
        _id: file.user,
        "cardReview.file": file.id,
        "cardReview.status": "pending",
      },
      {
        $addToSet: { "cardReview.viewers": req.user.id },
        $push: {
          audit: {
            actor: req.user.id,
            action: "view_student_card",
            at: new Date(),
          },
        },
      },
    );
    if (!result.matchedCount) return res.sendStatus(404);
    res.type("jpeg").send(decrypt(file.encrypted, file.user));
  });
  api.post("/admin/student-cards/:id/decision", reviewer, async (req, res) => {
    const { status, reason } = z
      .object({
        status: z.enum(["verified", "needs_info", "rejected"]),
        reason: str(400).min(5),
      })
      .parse(req.body);
    const at = new Date();
    const update = {
      $set: { cardReview: { status, reason, decidedAt: at } },
      $push: {
        audit: { actor: req.user.id, action: "card_" + status, at, reason },
      },
    };
    if (status === "verified") {
      const { institution, studentNumber, validUntil } = z
        .object({
          institution: str(150),
          studentNumber: str(80),
          validUntil: z.iso.date(),
        })
        .parse(req.body);
      const end = new Date(validUntil + "T23:59:59+05:30");
      if (end <= at) return res.status(400).json({ error: "Card is expired" });
      const normal = (s) =>
        s.normalize("NFKC").toUpperCase().replace(/[\s-]/g, "");
      if (!normal(studentNumber) || !normal(institution))
        return res.sendStatus(400);
      update.$set.studentKey = fingerprint(
        "student-card",
        JSON.stringify([normal(institution), normal(studentNumber)]),
      );
      update.$set.studentUntil = end;
    }
    let result;
    try {
      result = await User.updateOne(
        {
          "cardReview.file": req.params.id,
          "cardReview.status": "pending",
          "cardReview.expiresAt": { $gt: at },
          role: "student",
          suspended: { $ne: true },
          ...(status === "verified"
            ? { "cardReview.viewers": req.user.id }
            : {}),
        },
        update,
      );
    } catch (e) {
      if (e.code === 11000)
        return res.status(409).json({
          error: "This college and student number are already linked",
        });
      throw e;
    }
    if (!result.modifiedCount) return res.sendStatus(409);
    await CardFile.deleteOne({ _id: req.params.id });
    res.json({ status });
  });
}
