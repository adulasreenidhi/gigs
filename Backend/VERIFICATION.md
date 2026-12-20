# Verification workflow

All routes below use /api and the signed-in bearer token. Never put a phone, code, card image or ID number in a URL, analytics or application logs. No card data goes to OpenAI. Use only synthetic identities and images in this prototype.

## Configuration

Keep VERIFICATION_KEY in the backend environment. Use a separate stable 32-byte key (64 random hex characters). On a fresh checkout generate it with Node crypto.randomBytes(32).toString('hex') and store it as a secret environment variable. Do not commit it. Changing this key without migration breaks pending document review and duplicate detection.

- Local MOBILE_PROVIDER=demo requires loopback and DEMO_PAYMENTS=true. For a public Render prototype, set ALLOW_PUBLIC_DEMO_VERIFICATION=true in addition to MOBILE_PROVIDER=demo, DEMO_PAYMENTS=true, NODE_ENV=production and HOST=0.0.0.0. The backend also requires Render's RENDER=true environment and a VERIFICATION_KEY. This explicit opt-in returns the generated code to the caller; it sends no SMS and can only produce demoVerified, never verified. Anyone can complete this simulated step, so use fictional data only and do not treat it as trust, identity, eligibility or payment verification.
- For actual SMS set MOBILE_PROVIDER=twilio, TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_VERIFY_SERVICE_SID for a six-digit Twilio Verify service and restart. Configure provider-side spending limits and allowed destinations. Test with consent. Provider fees and regional restrictions may apply. Use HTTPS for deployment.
- In Twilio mode, the backend requires the combined verification before creating gigs or listings, applying, claiming, pitching, selecting, inviting, accepting assignments or publishing a plan. Existing deliveries, disputes, browsing and learning remain accessible. Switching a simulated account to SMS requires a fresh review. Payments remain simulated.
- Verification is a manual account check. It cannot guarantee legal identity, employment authority, institutional enrolment or authorship. Before production, add protected administrator authentication, recovery and phone replacement, consent and retention policies, private backup controls, provider monitoring, and institutional checks as appropriate.

## Shared mobile step

1. GET /verification for the current account's status, mode, masked suffix and badge flags. Do not convert demoVerified or reviewed into verified.
2. POST /verification/mobile/start with {"phone":"9000000001","consent":true} in demo only. Indian 10-digit mobiles and +91 format are accepted. Use the actual consenting user's number in SMS mode. Send at most four requests per account and per target in ten minutes, with a 60-second resend cooldown.
3. POST /verification/mobile/confirm with phone and the six-character string code. The local challenge expires in five minutes and permits five guesses. A successful verification consumes the challenge. Only a keyed duplicate-detection value and the last four digits are kept on the account. The SMS provider handles the actual destination and code in live mode.

## Students

1. After the mobile step, POST /verification/student-card with the raw JPEG or PNG file as body and headers Content-Type: image/jpeg or image/png and X-Card-Consent: true. No multipart wrapper. Maximum 4 MiB and 16 million pixels, at least 180 pixels per dimension. Show a preview and request permission. Instruct students to cover unnecessary fields, QR codes and barcodes before uploading. The image is re-encoded and encrypted in a separate MongoDB collection.
2. DELETE /verification/student-card withdraws a pending request. A pending file becomes inaccessible after 48 hours and MongoDB TTL cleanup removes expired records asynchronously. Old backups may outlive the document.
3. Admin GET /admin/student-cards lists request IDs. GET /admin/student-cards/:id/image returns the re-encoded JPEG to the reviewer and audits access. Fetch using the admin token and revoke any temporary object URL after viewing. Compare the name, college, enrolment number, validity and signs of tampering. Request clearer evidence if uncertain.
4. The same reviewer POSTs /admin/student-cards/:id/decision with status verified, needs_info or rejected and a short non-sensitive reason. Approval also requires institution, studentNumber and validUntil (YYYY-MM-DD, end of day India time). Use a consistent institution name. The college and enrolment number are combined into a keyed fingerprint to detect duplicates. Do not copy personal details into the reason. The image is deleted on decision. Rejected, withdrawn and expired requests may be resubmitted.
5. GET /me/card includes badge flags. Expired cards stop qualifying. A badge has no effect on the skill rating.

## Recruiters

Complete the mobile step and PUT /me/business as described in INTELLIGENCE.md. Admin GET /admin/users?pending=true lists candidates for review. Check business details and confirm the representative's connection through an independently established channel before approving POST /admin/users/:id/verify with status and reason. Editing the business profile returns it to review. GET /gigs/:id/trust distinguishes mobileVerified, reviewed, verified and demoVerified. No student card is required from businesses.
