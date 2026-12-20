# st. Gigs web

F1 covers the landing page, example passports, A.C.E. steps and sample gig briefs. F2 covers sign-up, sign-in, onboarding, account verification and a personal account page. The sample gigs on the landing page illustrate the format. They do not submit applications.

## Local demo

For the existing local workspace, open a VS Code terminal in the project root (the folder containing Backend and Frontend) and run `npm run dev`. This starts local MongoDB on 27027, the API on 5000 and Vite on 5173, reusing existing services. Wait for `st. Gigs ready` and leave the terminal running. Check [the proxied API](http://localhost:5173/api/health) for `"ok":true`. Running the command inside Frontend alone only starts Vite. The root command preserves your data and does not seed examples. For a fresh sample database use the separate demo steps below instead.

Use Node 24, MongoDB with mongod on PATH and a configured local Backend/.env. Use demo mobile verification and simulated payments for a walkthrough. Install packages with npm ci in each folder on a fresh checkout.

1. In Backend run `npm run demo` to start local MongoDB, seed the demo and start the API.
2. In Frontend run `npm run dev` and open [localhost:5173](http://localhost:5173).
3. Select Create my passport. Leave skills empty to try the demand-based practice plan. Open the account page to track it. Try the recruiter route at [/signup?role=recruiter](http://localhost:5173/signup?role=recruiter).

Use only fictional details and a synthetic ID image in demo mode. Demo phone confirmation and review do not issue a real verification badge. The browser keeps the session in sessionStorage. Sign out on shared devices.

In development, Vite proxies /api to the local backend without rewriting the path; leave VITE_API_URL empty to use that proxy. For deployment, set VITE_API_URL to the backend origin only (without /api) before building; the client adds /api to every request. Set CLIENT_ORIGINS on the backend to include the deployed frontend's exact origin. Keep all credentials on the server.

## Checks

- `npm test` exercises registration, skill discovery, learning progress, demo OTP, ID submission and withdrawal, login, recruiter setup and responsive layout with Chrome and a temporary MongoDB. It uses ports 5212 and 27029 and requires the sibling backend dependencies.
- `npm run build` creates dist. For deployment route /api to the backend and use index.html as the fallback for browser routes.
- [Desktop](previews/desktop.png) · [Mobile](previews/mobile.png)

## Student workspace (F3)

Student sign-in opens /dashboard. The account page links back to the dashboard after onboarding. Use /discover to filter and sort the loaded pages, and /work to track applications, accept terms and deliver work. The ₹500 plan compares the first 12 ranked gigs against skills and time. Only simulated payouts fill the progress bar. Active work reduces the suggested workload, and unselected applications never count as earnings. Run the browser test with CAPTURE_F3=yes to regenerate fictional student previews.

## F4–F9 workspace

Open /studio after signing in. Students use Studio from their dashboard. Recruiters and admins go directly to their workspace on sign-in. The sidebar becomes a section selector on phones.

- Student — open Skill Passport to submit evidence, answer assessment questions and manage sharing. Local opportunities lists matching requests. Draft a proposal before sending. Use My services, Saved gigs and Inbox to manage other opportunities.
- Recruiter — publish a gig in Hiring or draft a task breakdown in Project planner. Review applicants, compare up to four, select someone, review delivery and issue a simulated payment. Open published multi-task projects to coordinate team notes.
- Admin — use an admin provisioned via the Backend operator command. Review ID requests, business accounts, reports, assessments and disputes. Decisions require reasons. Use only fictional IDs in the demo.

For a walkthrough, use separate browser profiles for student and recruiter. Refresh the active section after the other person changes a record. The isolated smoke test uses a temporary admin and does not provision one in the local demo. Set CAPTURE_F3=yes to capture the additional Studio screens too.
