import mongoose from "mongoose";
const { Schema, model } = mongoose;
const user = new Schema(
  {
    name: String,
    email: { type: String, unique: true },
    hash: { type: String, select: false },
    role: String,
    suspended: Boolean,
    mobileMode: String,
    studentUntil: Date,
    phoneKey: { type: String, select: false },
    phoneSuffix: { type: String, select: false },
    studentKey: { type: String, select: false },
    cardReview: { type: Schema.Types.Mixed, select: false },
    discoverable: Boolean,
    device: String,
    interests: [String],
    learning: { skill: String, steps: [String], done: [Number] },
    business: {
      category: String,
      city: String,
      website: String,
      contact: String,
      status: String,
      submitted: Date,
    },
    audit: { type: [Schema.Types.Mixed], select: false, default: undefined },
    skills: [String],
    minutes: { type: Number, default: 60 },
    portfolio: [{ title: String, url: String, explanation: String }],
  },
  { timestamps: true },
);
user.index({ role: 1, discoverable: 1, skills: 1 });
user.index({ phoneKey: 1 }, { unique: true, sparse: true });
user.index({ studentKey: 1 }, { unique: true, sparse: true });
const challenge = new Schema({
  user: String,
  target: String,
  mode: String,
  secret: String,
  sid: String,
  remaining: Number,
  expiresAt: Date,
  sentAt: Date,
});
challenge.index({ user: 1 }, { unique: true });
challenge.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const MobileChallenge = model("MobileChallenge", challenge);
const document = new Schema({
  user: String,
  encrypted: Buffer,
  expiresAt: Date,
});
document.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const CardFile = model("CardFile", document);
export const User = model("User", user);
const evaluation = new Schema(
  {
    student: String,
    kind: String,
    skill: String,
    source: String,
    proof: Schema.Types.Mixed,
    questions: [String],
    answers: [String],
    status: String,
    feedback: String,
    scores: Schema.Types.Mixed,
    history: [Schema.Types.Mixed],
    appeal: String,
    shared: Boolean,
    audit: { type: [Schema.Types.Mixed], select: false, default: undefined },
  },
  { timestamps: true },
);
evaluation.index({ student: 1, source: 1 }, { unique: true });
evaluation.index({ status: 1, createdAt: 1 });
export const Evaluation = model("Evaluation", evaluation);
const template = new Schema(
  {
    skill: { type: String, unique: true },
    task: String,
    changes: [String],
    offer: String,
    steps: [String],
    minutes: Number,
    audit: { type: [Schema.Types.Mixed], select: false },
  },
  { timestamps: true },
);
export const Template = model("Template", template);
const sample = new Schema(
  { url: String, explanation: String, tools: String, at: Date },
  { _id: false },
);
const attempt = new Schema(
  {
    student: String,
    skill: String,
    task: String,
    changes: { type: [String], select: false, default: undefined },
    change: String,
    original: sample,
    revision: sample,
    shared: { type: Boolean, default: false },
  },
  { timestamps: true },
);
attempt.index({ student: 1, skill: 1 }, { unique: true });
export const Attempt = model("Attempt", attempt);
const need = new Schema(
  {
    owner: String,
    company: String,
    area: String,
    skill: String,
    observation: String,
    active: Boolean,
    location: {
      type: { type: String, enum: ["Point"] },
      coordinates: { type: [Number], default: undefined },
    },
  },
  { timestamps: true },
);
need.index({ active: 1, skill: 1, area: 1 });
need.index({ location: "2dsphere" });
need.index({ owner: 1, skill: 1 }, { unique: true });
export const Need = model("Need", need);
const terms = { deliveryHours: Number, revisionLimit: Number };
const requirements = { beginner: Boolean, device: String };
const service = new Schema(
  {
    ...terms,
    seller: String,
    title: String,
    brief: String,
    skills: [String],
    criteria: [String],
    minutes: Number,
    rupees: Number,
    active: Boolean,
  },
  { timestamps: true },
);
service.index({ active: 1, skills: 1, updatedAt: -1 });
service.index({ seller: 1, title: 1 }, { unique: true });
export const Service = model("Service", service);
const saved = new Schema(
  { owner: String, target: String },
  { timestamps: true },
);
saved.index({ owner: 1, target: 1 }, { unique: true });
saved.index({ owner: 1, createdAt: -1 });
export const Saved = model("Saved", saved);
const weekly = new Schema(
  {
    student: String,
    week: String,
    task: String,
    skill: String,
    url: String,
    explanation: String,
  },
  { timestamps: true },
);
weekly.index({ student: 1, week: -1 }, { unique: true });
export const Weekly = model("Weekly", weekly);
const plan = new Schema(
  {
    owner: String,
    budget: Number,
    brief: String,
    source: String,
    approvedAt: Date,
    teamNotes: [{ name: String, task: String, text: String, at: Date }],
    tasks: [
      {
        ...requirements,
        ...terms,
        title: String,
        brief: String,
        criteria: [String],
        skills: [String],
        minutes: Number,
        rupees: Number,
        mode: String,
      },
    ],
  },
  { timestamps: true },
);
plan.index({ owner: 1, createdAt: -1 });
export const Plan = model("Plan", plan);
const dispute = new Schema({
  escalatedAt: Date,
  escalation: String,
  decision: String,
  previous: String,
  openedAt: Date,
  resolvedAt: Date,
  outcome: String,
  entries: [
    { author: String, note: String, url: String, proposal: String, at: Date },
  ],
});
const gig = new Schema(
  {
    ...requirements,
    audit: { type: [Schema.Types.Mixed], select: false, default: undefined },
    ...terms,
    deliveryVersion: Number,
    escalated: Boolean,
    reports: [{ student: String, reason: String, at: Date }],
    outreach: [String],
    teamId: String,
    invitee: String,
    origin: String,
    alerts: [{ recipient: String, kind: String, at: Date, readAt: Date }],
    agreement: {
      type: new Schema(
        {
          title: String,
          brief: String,
          criteria: [String],
          rupees: Number,
          ...terms,
          acceptedAt: Date,
          dueAt: Date,
          student: String,
          recruiter: String,
        },
        { _id: false },
      ),
    },
    checked: [Number],
    disputes: [dispute],
    reviews: [
      {
        author: String,
        recipient: String,
        rating: Number,
        comment: String,
        at: Date,
      },
    ],
    receipt: {
      type: new Schema(
        { reference: String, rupees: Number, at: Date, provider: String },
        { _id: false },
      ),
    },
    owner: String,
    company: String,
    title: String,
    brief: String,
    criteria: [String],
    skills: [String],
    rupees: Number,
    minutes: Number,
    mode: String,
    applications: [{ student: String, note: String, at: Date }],
    worker: String,
    stage: { type: String, default: "open" },
    history: [{ stage: String, at: Date, note: String, url: String }],
    payment: { type: String, default: "demo_funded" },
    need: String,
    proposer: String,
  },
  { timestamps: true },
);
gig.index({ stage: 1, skills: 1, createdAt: -1 });
gig.index({ teamId: 1 });
gig.index({ "alerts.recipient": 1 });
gig.index({ invitee: 1, stage: 1 });
gig.index(
  { owner: 1, invitee: 1, origin: 1 },
  { unique: true, partialFilterExpression: { stage: "invited" } },
);
gig.index({ stage: 1, createdAt: -1 });
gig.index({ owner: 1, createdAt: -1 });
gig.index({ "applications.student": 1, createdAt: -1 });
gig.index({ worker: 1, payment: 1 });
gig.index({ owner: 1, stage: 1, payment: 1 });
gig.index(
  { need: 1, proposer: 1 },
  { unique: true, partialFilterExpression: { need: { $exists: true } } },
);
export const Gig = model("Gig", gig);
export async function connect() {
  await mongoose.connect(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 4000,
  });
  await Promise.all([
    User.init(),
    MobileChallenge.init(),
    CardFile.init(),
    Gig.init(),
    Attempt.init(),
    Need.init(),
    Plan.init(),
    Service.init(),
    Evaluation.init(),
    Template.init(),
    Saved.init(),
    Weekly.init(),
  ]);
}
