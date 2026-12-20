# st. Gigs • ACE API

Use Node 24.13+ and MongoDB Community (mongod on PATH). From Backend run `npm ci` on a fresh checkout. The current workspace already has dependencies and a private .env. To create one on a fresh checkout only, run

```powershell
node -e "const fs=require('fs');fs.writeFileSync('.env',fs.readFileSync('.env.example','utf8').replace('JWT_SECRET=','JWT_SECRET='+require('crypto').randomBytes(48).toString('hex')),{flag:'wx'})"
```

## Local demo

Run `npm run demo` for MongoDB, sample records and the API in one terminal. Check http://127.0.0.1:5000/api/health. Stop with Ctrl+C. Data persists in .mongo. Restarting does not reset completed tasks. Never expose the seeded database or these known passwords publicly.

- student@example.test and recruiter@example.test both use LocalDemo500!
- Claim the ₹200 chai poster and apply for the ₹300 captions. Sign in as the recruiter in a separate session to select the applicant. For each gig, accept the terms, complete the checklist and submit as the student. Approve then settle as recruiter. Both settlements together reach the demo ₹500 goal.
- Run `npm test` to use a disposable local database on 27028. No Atlas or AI key required.
- For development with separate processes use `npm run db`, then `npm run dev` in a second terminal. Optional `npm run seed` creates local examples. Do not run these alongside demo.
- For Atlas use a separate unseeded database, a scoped database user, your server IP in the access list and MONGODB_URI=mongodb+srv://USER:ENCODED_PASSWORD@CLUSTER/st_gigs with your actual cluster address. Run `npm start`. Keep passwords out of source control.

## Seeding prototype nearby requests

Google Places is optional. To add fictional nearby requests to an Atlas-backed prototype, first register a recruiter account on the deployed app. From the Backend directory, run `npm run seed:samples -- recruiter@example.com --confirm` with `MONGODB_URI` set to the deployed database. The command inserts three requests for Canva, web design and writing under that recruiter; repeat runs do not overwrite existing requests. They are located near the sample campus coordinates in Hyderabad, so test nearby search around that location. This does not create shared demo accounts.

On Render, run the command in the service Shell if available. For a separate Backend service, run the command as shown; for the combined root-directory service, use `npm run seed:samples --prefix Backend -- recruiter@example.com --confirm`. If using your local machine, keep the Atlas URI in the ignored `Backend/.env` file and make sure Atlas permits your current IP. Never commit or share the URI.

## Environment and React

The API binds to 0.0.0.0, and PORT defaults to 5000. An existing .env file is loaded on startup. HOST is used by local demo/seed safeguards; it does not change the API bind address. GET /health returns a simple 200 response. CORS always allows http://localhost:5173; set CLIENT_ORIGINS to a comma-separated list that includes the deployed frontend origin (scheme, hostname and port only, no trailing slash). Restart after editing. Protected endpoints independently require a signed token. JWT_SECRET signs eight-hour tokens and must stay private. Rotating it signs everyone out.

Set only VITE_API_URL in the React app, as in Frontend/.env.example. Restart Vite. Using the URL including /api, call

```js
const base = import.meta.env.VITE_API_URL
const response = await fetch(base + '/auth/login', {
  method: 'POST', headers: {'Content-Type':'application/json'},
  body: JSON.stringify({email,password})
})
if (!response.ok) throw Error('Login failed')
const {token} = await response.json()
const gigs = await fetch(base + '/gigs?matched=true', {
  headers: {Authorization: 'Bearer ' + token}
})
```

For phone testing on trusted private Wi-Fi use a fresh database name (without the demo accounts), npm start (the API binds to 0.0.0.0), Vite --host, CLIENT_ORIGINS including http://PC_LAN_IP:5173 and VITE_API_URL=http://PC_LAN_IP:5000/api. Keep MongoDB bound to loopback. Use test information only over HTTP. For deployment use HTTPS and ideally proxy /api on the frontend origin.

OPENAI_API_KEY is optional. OPENAI_MODEL is configurable. The coach sends only the gig title, criteria and missing skill labels to the Responses API with store disabled. Missing keys, timeout or provider errors return a local checklist. Never include secrets in gig text. Disable the key on public demos without cost controls.

## API contract

### Account checks

Use [mobile and ID review setup](VERIFICATION.md) before testing trust badges. The local demo uses simulated codes and synthetic cards. The real SMS configuration gates new marketplace commitments on mobile and admin review.

See [Phases 5.1–5.4](INTELLIGENCE.md) for onboarding, demand, grading, project defence, recruiter recommendations, admin provisioning and dispute escalation.

### Phase 5 growth and repeat work

Prefix all paths with /api and send the bearer token. Lists default to page 1 with 12 rows except notifications (20). No new keys or external messaging services are needed.

**Quick demo** — Sign in as the recruiter, GET /services?skill=canva and POST /services/:id/book with {"note":"Saturday campus lunch poster with a 1 PM start"}. Sign in as the student, GET /notifications and GET /invitations, then POST /invitations/:id/accept. The invitation ID is the gig ID for the agreement, checklist, submission and simulated settlement steps below. Once paid, the recruiter can send a new offer through /gigs/:id/rehire.

**Listings and invitations**

- Example scope for a listing or direct invitation: {"title":"Event poster","brief":"Square poster for the campus festival","skills":["canva"],"minutes":45,"rupees":250,"criteria":["Square PNG","Editable source"],"deliveryHours":48,"revisionLimit":2}.
- Students POST /services or replace their listing with PUT /services/:id using the full scope and optional active flag (defaults true). Set active false to pause. Active skills must be in the student profile. GET /me/services includes paused listings. GET /services lists active services with an optional exact skill filter.
- Recruiters book a listing with a note. The server takes the price and deliverables from the listing. POST /gigs/:id/rehire requires a previously settled gig owned by this recruiter. POST /talent/:id/invite requires an eligible saved student. Both accept a new scope. These are private requests. They do not assign a student until accepted. One outstanding request per recruiter, student and source is allowed.
- GET /invitations lists pending offers. Students POST /invitations/:id/accept or /decline. Recruiters POST /invitations/:id/withdraw. GET /work keeps outcomes. GET /gigs/:id/trust is available before accepting.
- PUT or DELETE /saved/:gigId to bookmark or remove a gig. GET /saved includes the current stage. PUT or DELETE /talent/:studentId manages recruiter bookmarks. GET /talent is private to the recruiter. A student must have an active listing or an eligible application with that recruiter.

**Return visits**

- GET /me/roadmap counts only demo settlements. Milestones start at ₹500, ₹1,000, ₹5,000, ₹10,000 and ₹25,000, followed by ₹5,000 steps. From up to 24 ranked options, suggest exact skill matches that fit the student's time. The first plan and up to two laterSessions each contain at most three tasks. Prefer the shortest route to the target in each session, otherwise maximize progress. Potential amounts do not count as paid or guarantee availability or selection. Check /me/actions for existing work first.
- GET /notifications returns items and the full unread count. PUT /notifications/:id/read marks one item read. Fetch on app focus or refresh. Alerts are in-app only and generated for new activity, including applications, decisions, invitations, pitches, reviews and delivery events.
- GET /weekly returns a private, unpaid practice prompt rotating Mondays at midnight India time. POST /weekly with the returned week and skill plus an HTTPS url and explanation (20–800 characters). One submission per student each week. GET /weekly/history lists previous work. It does not automatically verify a skill.

**Team work** — Publishing a multi-task plan returns a teamId. GET /teams/:id shows task status and the last 100 shared notes to the recruiter and assigned students. POST /teams/:id/notes with {"task":"gig ID from this plan","text":"Poster layout ready for the caption writer"}. Notes are shared with current and future team members. Keep private files and payout details in the separate delivery flows. Each task has an independent agreement and payment. This is a shared board for separate roles, without joint applications or splitting a single payout.

### Phase 4 delivery and trust

Use the /api prefix and bearer token. The steps below apply to selected applicants, instant claims and accepted pitches.

1. Offer deliveryHours (1–720, default 48) and revisionLimit (0–5, default 2) when posting a gig, editing a plan task or pitching. Recruiter posting or accepting the pitch sets the offer. GET /gigs/:id/trust shows aggregate demo assignments, approvals, settlements, active disputes, student ratings of the recruiter and average time from first submission to first review. Missing ratings or review times are null. These are activity indicators only. The verification flag records an admin review of the demo business profile.
2. GET /gigs/:id/delivery gives both participants the terms, criteria, review history, evidence and receipt when available. The student sends POST /gigs/:id/agreement/accept with {"accept":true}. This records the current scope, price, parties, revision limit and deadline. The clock starts on acceptance. Overdue is advisory. No fee, cancellation or automatic payout follows. Existing assignments without an agreement must accept before submitting.
3. PUT /gigs/:id/checklist replaces the student's list of completed zero-based criterion indices. For two completed criteria send {"checked":[0,1]}. POST /gigs/:id/submit with {"url":"https://example.org/demo","note":"Editable file and preview included"}. Use a stable link with appropriate access controls. The backend does not verify file contents.
4. The recruiter can POST /gigs/:id/revise with {"note":"Increase the headline size"} or POST /gigs/:id/approve with {}. A revision clears checklist progress and keeps earlier submission links. Approval unlocks POST /gigs/:id/settle with {} for the recruiter. Only one simulated receipt is issued. The student can inspect GET /earnings?page=1. Amounts are whole rupees. The approved amount is also returned as pending for compatibility. Never add those two fields together. Only paid advances the ₹500 goal.
5. Each participant can POST /gigs/:id/reviews once after settlement with {"rating":5,"comment":"Clear and timely communication"}. Use an integer 1–5. The other participant is inferred from the gig. Comments are private to both parties. Recruiter ratings of students are summarized in the Skill Passport.

**Disputes** — Either participant may POST /gigs/:id/disputes before settlement with {"note":"The requested change is outside the original brief","url":"https://example.org/evidence","proposal":"resume"}. The HTTPS evidence URL is optional. This freezes delivery and settlement. POST /gigs/:id/disputes/respond with the same shape to propose different terms. GET /gigs/:id/delivery returns disputes and entries in chronological order. Only the other participant can POST /gigs/:id/disputes/accept with {"entryId":"latest entry _id"}. Resume restores the previous stage. Approve requires submitted work and moves it to pending settlement. Cancel closes unapproved work without payment. The dispute thread supports 30 entries. Either participant can escalate to an administrator as described in INTELLIGENCE.md. No automatic timeout applies.

**Payment boundary** — app/payments.js issues demo receipts only. No bank data or provider secrets are needed. For live payments design separate payment initiation, provider authentication, verified webhook processing, reconciliation and duplicate-event handling. A recruiter click must never certify a real transfer.

### Phase 3 demo and provider setup

Run npm run demo and log in with the local accounts. Use /api before each path and send the account's bearer token. No additional credentials are required for the local flow. The health indicators aiConfigured and placesConfigured only check whether environment settings exist.

**Matching** — GET /gigs?matched=true returns partial and full matches. Each required skill contributes an equal share of 80 points, with half credit for a related skill, plus 20 points for fitting the time available. Related skills still appear in missing. The score estimates fit, never odds of selection. For tied scores, rank by number of exact skills with shared revised practice or approved demo gigs, counted once per skill. Unshared challenges are excluded. An instant gig requires exact skills, enough time and demo funding. /me/actions uses the same ranking for recent matches.

**Recruiter plan**

1. POST /plans with {"brief":"Design a mobile website, a poster and three captions","budget":1500,"useAI":false}. Local templates cover websites, social graphics, copy, videos and spreadsheets. Estimates divide whole rupees roughly by minutes. For unfamiliar work, replace the generic placeholder with actual deliverables, criteria and skills. Review text copied from the brief before publication.
2. Read the returned _id, source and tasks. GET /plans retrieves your saved drafts and approvals. Edits stay in the frontend until confirmation. Each task uses the POST /gigs fields below. Plan approval requires 1 to 6 unique task titles and an exact budget total. Drafts do not appear in discovery.
3. POST /plans/:id/publish with confirm set to true and tasks set to the reviewed task array. Approved terms are locked. The returned gigs array contains the published IDs. In standalone MongoDB, batch writes are not transactional. Retry with the same reviewed terms if interrupted. The backend reuses IDs without reopening previously claimed tasks.
4. Optional AI uses OPENAI_API_KEY and OPENAI_MODEL. Send useAI true only after recruiter consent to share the brief and budget with OpenAI. The Responses API uses structured outputs and store false. A missing key, timeout or invalid output produces source local_fallback. Never include sensitive information in a brief.

**Nearby businesses**

- Recruiter PUT /radar/needs accepts an optional location object with lat and lng for a public business. Omit it to keep the current location or send null to remove it. Store only coordinates the business is comfortable making discoverable.
- Student POST /radar/nearby with {"lat":17.3865,"lng":78.4867,"radiusMeters":500,"includeGoogle":false}. These are example coordinates near the fictional Campus Cafe. Radius range is 100–10000 metres, default 2500. Ask for permission before accessing a device location. The application does not save student coordinates. Opportunities lists at most 20 active skill-matched requests in distance order. Distances round to 50 metres. Use the returned need _id with the existing pitch endpoint when canPitch is true.
- Optional Google search requires GOOGLE_PLACES_API_KEY in Backend/.env. Enable Places API (New) in a billing-enabled Google Cloud project and restrict the key to that API and the deployed server IP where available. Configure quotas. Restart Express. No React key is required. See [Google setup](https://developers.google.com/maps/documentation/places/web-service/get-api-key).
- With explicit consent set includeGoogle true to send the search centre, category and radius to Google. Category accepts cafe (default), restaurant, gym, clothing_store or bakery. External status is off, not_configured, unavailable or ok. Local results remain available when Google fails. External places are public information with no confirmed need or in-app pitch. A missing website field proves nothing about actual website ownership. Keep external results separate, do not persist them or feed them into AI. Follow [Google display and attribution rules](https://developers.google.com/maps/documentation/places/web-service/policies), including the Google Maps logo and relevant third-party credits. Do not plot Places results on a non-Google map.

### Phase 2 walkthrough

Start npm run demo. Log in as the student. All paths below use the /api prefix and bearer token.

1. POST /skills/discover with {"activity":"I design websites for friends","tools":"Figma"}. Keyword rules suggest tracks and a follow-up question. Confirm with PUT /me/profile using {"skills":["canva","writing","web design"],"minutes":60}. This replaces the skill list. Omitted portfolio links are preserved.
2. GET /challenges lists five fictional practice briefs. POST /challenges with {"skill":"web design"} starts or resumes one attempt per track. POST /challenges/:id/original with {"url":"https://example.org/design","tools":"Figma","explanation":"I put the menu first for phone users."}. The server reveals a randomized change after the first submission. POST /challenges/:id/revision with the same fields, a revised work link and a different explanation of at least 20 characters. Both submissions are final. Use stable version links.
3. GET /me/passport separates declared skills, portfolio, practice and approved demo work. PUT /challenges/:id/sharing with {"shared":true} makes both versions and explanations visible to recruiters whose gigs you applied or pitched to. Send false to revoke future access. External URLs retain their own permissions. Practice submissions are initially unreviewed. Request grading via /evaluations. The server does not open links or certify originality.
4. GET /radar?area=campus returns matching, opted-in needs, including Campus Cafe. POST /radar/draft with {"company":"Campus Cafe","deliverable":"a mobile menu mockup","rupees":500,"minutes":60} generates editable text locally for any business. Nothing is stored or sent by this step.
5. POST /radar/:id/pitch with {"deliverable":"a mobile menu mockup","rupees":500,"minutes":60,"criteria":["Show hours and directions","Link the menu"],"message":"Would a mobile menu mockup help your customers?"}. Use the need ID. This is an in-app proposal only. One pitch per student per need, including after withdrawal. Pitch ID becomes the gig ID. POST /pitches/:id/withdraw before acceptance to cancel.
6. As recruiter use GET /me/actions and GET /gigs/:id/applicants to read the proposal. GET /gigs/:id/applicants/:studentId/passport shows evidence to the owning recruiter. POST /pitches/:id/accept assigns the work with simulated funding. Alternatively POST /pitches/:id/decline. Accepted work follows submit, approve and settle below.
7. Recruiters manage one need per track via PUT /radar/needs with {"skill":"web design","area":"campus","observation":"Customers need a mobile menu","active":true}. Setting active to false stops new pitches. Existing proposals keep the original scope. GET /radar lists own needs. No external directory lookup or email delivery.
8. GET /me/actions on return. Students receive unfinished practice, active work, up to three unpitched leads and recent matches from the last seven days. Recruiters receive pending decisions, reviews and demo settlement tasks. GET /work retains outcomes. This feed runs on request without scheduled messages.

All routes below start with /api. Send JSON. Except health and auth, use Authorization Bearer. List pages use ?page=1 and up to 12 results.

| Method and path | Input or behavior |
|---|---|
| POST /auth/register | name, email, password (10+ characters), role (student or recruiter) |
| POST /auth/login | email, password |
| GET /me | Current account |
| PUT /me/profile | Student replaces skills (string array), minutes available, portfolio (array of title, HTTPS url and explanation objects, defaults empty) |
| GET /gigs | Ranked open gigs. matched=true requires an exact or related skill |
| GET /gigs/:id | Details and personalized status |
| POST /gigs | Recruiter sends title, brief, criteria (string array), skills (string array), minutes, rupees (whole number), mode (apply or instant) |
| POST /gigs/:id/coach | Student checklist and advice |
| POST /gigs/:id/claim | Instant only, all declared skills and enough time required |
| POST /gigs/:id/apply | Optional note, maximum 50 applicants per gig |
| GET /gigs/:id/applicants | Owner only, sorted by fit and evidence before pagination |
| POST /gigs/:id/select | Owner sends studentId. Other applicants see not_selected |
| GET /work | Own posts or applications with history |
| POST /gigs/:id/submit | Assigned student accepts terms and completes checklist first, then sends HTTPS url and note |
| POST /gigs/:id/revise | Recruiter sends note within agreed revision limit |
| POST /gigs/:id/approve | Moves payment to demo_pending |
| POST /gigs/:id/settle | Simulates a successful payout once |
| GET /earnings | Student totals, goal and remaining rupees |

A conflicting transition returns 409. Refresh /work or the delivery endpoint. Each posting represents one payable task. DEMO_PAYMENTS=true enables simulated funding on creation and simulated settlement. Setting false disables creation and settlement. Business approval and human assessment are manual demo workflows. There is no live payment provider. Portfolio entries are self-reported links. Use only fictional data. Public launch still needs verification, abuse controls, account recovery, operational review processes and a payment provider.
