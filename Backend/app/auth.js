import { scrypt, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { User } from "./db.js";
const secret = process.env.JWT_SECRET;
if (!secret || secret.length < 32)
  throw Error("Set a random JWT_SECRET (32+ characters)");
const derive = promisify(scrypt);
export const str = (max = 200) => z.string().trim().min(1).max(max);
export const skills = z
  .array(str(45).toLowerCase())
  .min(1)
  .max(20)
  .transform((a) => [...new Set(a)]);
export const url = z.url({ protocol: /^https$/ }).max(1500);
const credentials = z.object({
  email: z.email().max(254).toLowerCase(),
  password: z.string().min(10).max(128),
});
const registration = credentials.extend({
  name: str(80),
  role: z.enum(["student", "recruiter"]),
});
const profile = z.object({
  skills: z.union([skills, z.array(z.never()).max(0)]),
  discoverable: z.boolean().optional(),
  device: z.enum(["phone", "computer"]).optional(),
  interests: z.array(str(45).toLowerCase()).max(15).optional(),
  minutes: z.int().min(5).max(1440),
  portfolio: z
    .array(
      z.object({
        title: str(),
        url,
        explanation: str(800),
      }),
    )
    .max(8)
    .optional(),
});
export async function hash(password) {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + (await derive(password, salt, 64)).toString("hex");
}
function session(res, user) {
  const token = jwt.sign({ sub: user.id }, secret, { expiresIn: "8h" });
  res.json({ token, id: user.id, role: user.role, name: user.name });
}
export async function register(req, res) {
  const { password, ...data } = registration.parse(req.body);
  const user = await User.create({ ...data, hash: await hash(password) });
  res.status(201);
  session(res, user);
}
export async function login(req, res) {
  const { email, password } = credentials.parse(req.body);
  const user = await User.findOne({ email }).select("+hash");
  const [salt, key] = user?.hash?.split(":") ?? ["none", ""];
  const candidate = await derive(password, salt, 64);
  if (!key || !timingSafeEqual(candidate, Buffer.from(key, "hex")))
    return res.status(401).json({ error: "Invalid credentials" });
  if (user.suspended) return res.sendStatus(403);
  session(res, user);
}
export async function authenticate(req, res, next) {
  let id;
  try {
    id = jwt.verify(
      req.get("authorization")?.match(/^Bearer (.+)$/)?.[1],
      secret,
      { algorithms: ["HS256"] },
    ).sub;
  } catch {
    return res.status(401).json({ error: "Sign in again" });
  }
  req.user = await User.findById(id);
  if (!req.user) return res.sendStatus(401);
  if (req.user.suspended) return res.sendStatus(403);
  next();
}
export const role = (expected) => (req, res, next) =>
  req.user.role === expected ? next() : res.sendStatus(403);
export async function update(req, res) {
  req.user.set(profile.parse(req.body));
  await req.user.save();
  res.json(req.user);
}
