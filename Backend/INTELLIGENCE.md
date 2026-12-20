# ACE backend integration guide • Phases 5.1–5.4

All paths below follow /api. Use a bearer token and JSON. Run npm run demo from Backend. Payments, opportunities and business reviews in the local database are demonstrations. Use fictional data. There are no frontend changes.

## 5.1 Demand and onboarding

PUT /me/profile accepts {"skills":[],"minutes":30,"device":"phone","interests":["canva"],"discoverable":false}. Skills and minutes replace prior values. Omit optional fields to preserve them. Device is phone or computer. Interests use skill names. Discovery is off unless the student opts in.

GET /skills/demand ranks open, demo-funded public gigs with remaining application capacity. Phone users exclude computer-only requirements. Recruiter POST /gigs and plan tasks accept optional beginner (default false) and device (any or computer). The market response is capped at 50 rows and recommendations at five new skills. The counts last7 and last30 refer to still-open gigs created within those periods. Median means offered whole-gig price in INR, including multi-skill gigs. Declared supply counts active student profiles, not independently qualified people.

The score weights active demand 30, beginner share 20, demand relative to supply 15, estimated accessibility 15, median price 10 and matching interests 10. Sample sizes and learning estimates matter. No rows means insufficient local demand data. These numbers do not represent the broader Indian labour market.

PUT /me/learning with {"skill":"canva"} selects a five-step path. PUT again with {"skill":"canva","done":[0,1]} replaces completed indices. GET /skills/demand returns current progress. Changing tracks replaces the active plan. Learning alone never adds skills or grades.

## 5.2 Evidence and ratings

1. GET /me/card or /me/passport. A new student starts unrated. Adding ordinary profile links does not award points.
2. POST /evaluations to request grading. Send {"kind":"challenge","id":"completed attempt ID"} after both versions, {"kind":"weekly","id":"weekly submission ID"} or a portfolio object such as

```json
{
  "kind": "portfolio",
  "skill": "react",
  "title": "Café menu",
  "url": "https://github.com/OWNER/REPO",
  "contribution": "I built the search and filter controls.",
  "paths": ["src/App.jsx"],
  "useAI": false
}
```

3. Answer the two returned questions through POST /evaluations/:id/defend with {"answers":["Explain your own contribution here.","Explain how you would make the change here."],"useAI":false}. Each answer must contain 20–1400 characters. GET /me/evaluations lists the student's submissions. Pending items require admin grading.
4. PUT /evaluations/:id/sharing with {"shared":true} allows that grade and work title to contribute to recruiter cards. Original assessment links and explanations have a separate sharing switch in Phase 2. Private evaluation answers and project source are omitted from recruiter cards. Account owners can see all their own grades.
5. POST /evaluations/:id/appeal with {"reason":"Describe the disputed assessment."} once per grade. An appeal temporarily withdraws the grade and resets sharing. A human decision replaces the grade. GET /me/rating-history shows score changes, feedback and before/after totals.

### Evidence handling

Omit paths to submit an ordinary HTTPS artifact for manual review. For public GitHub repositories, paths asks the server to retrieve up to three selected text files from one commit. Each must be at most 100 KB. Only the first 5,000 characters per file are retained. The stored snapshot is accessible to the student and reviewing administrators. Never include secrets or third-party private information. No checkout, build or execution occurs. Repository ownership and authorship are unverified. No GitHub token is needed. Public API rate limits may apply.

Optional OpenAI assessment requires AI_ASSESSMENT_ENABLED=true, OPENAI_API_KEY and OPENAI_MODEL in Backend/.env, followed by a restart. Explicit useAI on submission requests tailored questions. Explicit useAI on defence separately requests grading. GitHub evidence and the relevant student inputs are sent to OpenAI with store false. Declining either step uses template questions or manual review. Missing credentials, insufficient evidence and invalid scores use the manual queue. Other project links, practical tasks and weekly entries require a human review. Treat AI feedback as provisional and never as proof of authorship.

Version 1 rubric uses quality, understanding and adaptation on a 1–5 scale. Practical score is 70% quality and 30% understanding. Modification uses adaptation. Portfolio and weekly scores mix 80% practical score with 20% adaptation. The overall and per-skill scores average each available category and normalize weights across practical 30%, portfolio 25%, modification 20%, weekly 10% and settled recruiter feedback 15%. Confidence counts scored items and coverage, not a probability. No paid history is required.

## 5.3 Recruiters

- PUT /me/business with {"category":"Cafe","city":"Hyderabad","contact":"owner@example.org"} and an optional HTTPS website. Edits return the profile to pending. GET /gigs/:id/trust includes the admin review flag.
- POST /gigs returns recommendations. GET /gigs/:id/recommendations?firstChance=true filters to opt-in candidates with zero settled gigs. GET /gigs/:id/applicants includes applicant cards even when general discovery is off.
- POST /gigs/:id/compare accepts {"students":["student ID"]} for up to four eligible candidates or existing applicants. POST /gigs/:id/invite accepts {"student":"student ID"} to invite an eligible student to apply or claim. This creates an in-app alert, not an assignment.
- POST /gigs/:id/trial accepts student plus a new scope (title, brief, skills, criteria, minutes and rupees). The offer is a separate demo-funded invitation. The original job stays open.
- Ranking weights skill compatibility 30, skill rating 25, relevant shared or settled work 20, available time 10, overall ACE 10 and review reliability 5. Missing ratings are omitted and weights normalized. First Chance and fit are advisory. Scores never auto-select a candidate. Current ranking evaluates the eligible pool in memory before paging. Load-test it before large-scale deployment.

## 5.4 Administrator operations

See [mobile and student verification](VERIFICATION.md) for the required phone check before a business can be approved and the separate student card review queue.

With MongoDB running, use a separate terminal in Backend and run `npm run admin -- ops@example.test` with an unused address. Save the generated password immediately and sign in via POST /auth/login. The CLI only creates new accounts and cannot promote an existing public user. No default admin credentials exist. Use the same database as the running API. Only trusted operators should have shell access.

All administrator changes require a reason of at least five characters. GET /admin/audit returns recent recorded decisions. Status changes and their audit records are written together on the affected document. This is an operational audit log, not immutable storage.

| Operation | Endpoints and body fields |
|---|---|
| Accounts | GET /admin/users and PUT /admin/users/:id/status with suspended boolean and reason. Suspended accounts cannot sign in or use existing tokens while suspended. Moderate their open posts separately. |
| Business review | GET /admin/users?pending=true and POST /admin/users/:id/verify with status verified, needs_info or rejected and reason. Manual demo review does not establish legal identity. |
| Listings | Student POST /gigs/:id/report with reason. GET /admin/gigs?reported=true and PUT /admin/gigs/:id/status with hidden boolean and reason. Only open or hidden listings can be moderated. |
| Catalogue | GET /admin/templates and PUT /admin/templates with skill, task, changes (2–8 strings), steps (five strings), offer, minutes (10–10000) and reason. Existing attempts retain their original change options. |
| Grading | GET /admin/evaluations?status=pending or appealed. POST /admin/evaluations/:id/grade with quality, understanding, adaptation (each 1–5), feedback (10+ characters) and reason. Only pending or appealed work is gradable. |
| Disputes | Either participant can POST /gigs/:id/disputes/escalate with reason. GET /admin/disputes lists escalations. POST /admin/disputes/:id/resolve with outcome resume, approve or cancel and reason. Approval requires submitted work. Already approved payments cannot be cancelled. Approval never settles money. |
| Analytics | GET /admin/analytics returns role counts, gig and evaluation states, demand, rehires, total settled demo earnings and average hours from registration to crossing ₹500 for students who reached it. |
