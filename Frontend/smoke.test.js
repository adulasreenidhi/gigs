import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { createServer } from "vite";
import { chromium } from "playwright";
import { createRequire } from "node:module";
const require = createRequire(
  new URL("../Backend/package.json", import.meta.url),
);
const host = "127.0.0.1",
  origin = "http://127.0.0.1:5212";
Object.assign(process.env, {
  CLIENT_ORIGINS: origin,
  JWT_SECRET: randomUUID(),
  OPENAI_API_KEY: "",
  GOOGLE_PLACES_API_KEY: "",
  DEMO_PAYMENTS: "true",
  HOST: host,
  MOBILE_PROVIDER: "demo",
  VERIFICATION_KEY: randomUUID().replaceAll("-", "").repeat(2),
  MONGODB_URI:
    "mongodb://127.0.0.1:27029/test_" + randomUUID().replaceAll("-", ""),
  VITE_API_URL: "",
});
const { app } = await import("../Backend/app/api.js");
const { connect, Gig, User } = await import("../Backend/app/db.js");
test("Student and recruiter journeys", async (t) => {
  const dir = mkdtempSync(".mongo-test-");
  const db = spawn(
    "mongod",
    ["--bind_ip", host, "--port", "27029", "--dbpath", dir],
    { windowsHide: true },
  );
  let api, web, browser;
  t.after(async () => {
    await browser?.close();
    await web?.close();
    api?.close();
    await require("mongoose").disconnect();
    if (db.exitCode === null && db.pid) {
      const done = once(db, "exit");
      db.kill();
      await done;
    }
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  });
  await new Promise((resolve, reject) => {
    db.once("error", reject);
    db.once("exit", () => reject(Error("MongoDB exited")));
    db.stdout.on("data", (c) => {
      if (c.includes("Waiting for connections")) resolve();
    });
  });
  await connect();
  await Gig.create({
    company: "Campus Café",
    owner: "0123456789abcdef01234567",
    brief: "Design a poster for our café.",
    criteria: ["Use our logo"],
    title: "Poster for a café",
    stage: "open",
    mode: "apply",
    payment: "demo_funded",
    skills: ["canva"],
    rupees: 500,
    beginner: true,
    minutes: 60,
  });
  const built = process.env.SERVE_FRONTEND === "true";
  api = app.listen(built ? 5212 : 0, host);
  await once(api, "listening");
  if (!built) {
    web = await createServer({
      cacheDir: "node_modules/.vite-smoke",
      server: {
        port: 5212,
        host,
        proxy: { "/api": "http://127.0.0.1:" + api.address().port },
      },
    });
    await web.listen();
  }
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const p = await browser.newPage({ reducedMotion: "reduce" });
  p.setDefaultTimeout(5000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const fill = (name, value) => p.locator('[name="' + name + '"]').fill(value);
  const fits = async () =>
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      p.url(),
    );
  const visible = (text) =>
    p.getByText(text, { exact: true }).first().waitFor();
  try {
    await p.goto(origin, { waitUntil: "networkidle" });
    for (const width of [320, 375, 390, 768, 1024, 1366, 1440]) {
      await p.setViewportSize({ width, height: 850 });
      await fits();
    }
    await p.locator(".center .plastic").click();
    assert.equal(
      await p.locator(".center .plastic").getAttribute("aria-pressed"),
      "true",
    );
    await p.keyboard.press("ArrowRight");
    await p.locator(".center .plastic:focus").waitFor();
    await click("Next passport");
    await p.setViewportSize({ width: 360, height: 760 });
    await p.getByText("Create my passport").click();
    await fill("name", "Asha Demo");
    await fill("email", "asha@example.com");
    await fill("password", "Example-pass-78");
    await click("Create account");
    await visible("Explore in-demand skills");
    await fits();
    await p.locator("summary").click();
    await fill("activity", "Designed a poster using Canva");
    await click("Suggest skills");
    await p.locator("details .pick").first().waitFor();
    await click("Explore in-demand skills");
    await p.locator(".pick").first().click();
    async function otp(number) {
      await p.locator("input[type=tel]").fill(number);
      await p.getByRole("checkbox").check();
      await click("Get demo code");
      const code = (await p.getByText(/^Demo code /).innerText())
        .split(" ")
        .pop();
      await fill("code", code);
      await click("Confirm code");
    }
    await otp("9000000001");
    const buffer = await require("sharp")({
      create: { width: 400, height: 240, channels: 3, background: "blue" },
    })
      .png()
      .toBuffer();
    await p
      .locator("input[type=file]")
      .setInputFiles({ name: "sample.png", mimeType: "image/png", buffer });
    await p.getByRole("checkbox").check();
    await fits();
    await click("Submit ID for review");
    await click("Withdraw submission");
    await visible("Submit ID for review");
    await p.getByText("Go to my account").click();
    await visible("Unrated");
    assert.ok(
      (await p.locator(".personal .plastic").boundingBox()).height > 145,
    );
    await p.getByRole("checkbox").first().click();
    await p
      .getByRole("checkbox")
      .first()
      .and(p.locator(":checked:enabled"))
      .waitFor();
    await p.reload();
    await visible("Unrated");
    assert.ok(await p.getByRole("checkbox").first().isChecked());
    await fits();
    await click("Sign out");
    await fill("email", "asha@example.com");
    await fill("password", "Example-pass-78");
    await click("Sign in");
    await visible("Hi, Asha.");
    await fits();
    await p.getByRole("link", { name: "My account" }).click();
    await visible("Unrated");
    await p.getByText("Edit skills and preferences").click();
    await click("Canva");
    await click("Writing");
    await click("Save and continue");
    await p.getByText("Go to my account").click();
    await visible("Unrated");
    const student = await User.findOne({ email: "asha@example.com" });
    const owner = "0123456789abcdef01234567";
    const gigs = [
      ["Write launch captions", "writing", 300, 45, "apply", "Campus Café"],
      ["Design a chai poster", "canva", 200, 35, "instant", "Chai House"],
      ["Create a loyalty card", "canva", 300, 75, "apply", "Campus Café"],
      ["Write a café FAQ", "writing", 350, 75, "apply", "Bean Club"],
      ["Edit a launch reel", "video editing", 500, 90, "apply", "Campus Café"],
      ["Update a price list", "canva", 200, 25, "apply", "Chai House"],
    ];
    for (const [title, skill, rupees, minutes, mode, company] of gigs) {
      const paid = title === "Update a price list";
      await Gig.create({
        owner,
        title,
        company,
        skills: [skill],
        minutes,
        mode,
        rupees,
        brief: "Create a square poster for ₹30 masala chai.",
        criteria: ["Include the price", "Use the supplied logo"],
        beginner: true,
        ...(paid
          ? {
              worker: student.id,
              applications: [{ student: student.id, at: new Date() }],
              stage: "approved",
              payment: "demo_paid",
            }
          : {}),
      });
    }
    await p.getByRole("link", { name: "Dashboard" }).click();
    await visible("₹300 to go");
    await p.locator(".job").first().waitFor();
    async function preview(screen) {
      for (const width of [320, 375, 1280]) {
        await p.setViewportSize({ width, height: width === 375 ? 812 : 850 });
        await p.evaluate(() => document.fonts.ready);
        await fits();
        await p.mouse.move(0, 0);
        if (process.env.CAPTURE_F3 && width !== 320)
          await p.screenshot({
            path: "previews/" + screen + "-" + width + ".png",
            fullPage: true,
          });
      }
    }
    await preview("dashboard");
    await p.getByRole("link", { name: "Find all gigs" }).click();
    await p.locator(".job").first().waitFor();
    await preview("discover");
    await p.getByLabel("Filter gigs").selectOption("instant");
    await p.getByLabel("Search gigs").fill("chai");
    assert.equal(await p.locator(".job").count(), 1);
    await p.locator(".job").click();
    await visible("Claim this gig");
    await preview("brief");
    await click("Claim this gig");
    await click("Accept terms and start");
    await p.getByLabel("Include the price").check();
    await p.getByLabel("Use the supplied logo").check();
    await fill("url", "https://example.com/work");
    await fill("note", "Poster ready for review");
    await click("Submit work");
    await visible("Work submitted");
    await p.getByText("View my work", { exact: true }).click();
    await visible("Design a chai poster");
    await p
      .getByRole("link", { name: "Find gigs", exact: true })
      .first()
      .click();
    await p.getByText("Write launch captions").click();
    await click("Send application");
    await visible("Application sent");
    await p.getByText("View my work", { exact: true }).click();
    await visible("Applied");
    await preview("work");
    await p.getByRole("link", { name: "Dashboard" }).click();
    await visible("₹300 to go");
    await visible(
      "₹200 in active work and pending payments. This hasn’t been paid yet.",
    );
    await Gig.updateOne(
      { title: "Design a chai poster" },
      { stage: "approved", payment: "demo_paid" },
    );
    await p.reload();
    await visible("₹100 to go");
    await Gig.updateOne({ title: "Design a chai poster" }, { rupees: 350 });
    await p.reload();
    await visible("Goal complete");
    await click("Sign out");
    await p.goto(origin + "/signup?role=recruiter");
    await fill("name", "Demo Cafe");
    await fill("email", "cafe@example.com");
    await fill("password", "Example-pass-79");
    await click("Create account");
    await fill("category", "Cafe");
    await fill("city", "Pune");
    await click("Submit for review");
    await otp("9000000002");
    await visible("Business · Pending");
    await fits();
    p.on("dialog", (d) => d.accept());
    const studio = async (tab) => {
      await p.goto(origin + "/studio/" + tab, { waitUntil: "networkidle" });
      await fits();
    };
    const summary = async (text) =>
      p.locator("summary").filter({ hasText: text }).first().click();
    const login = async (email, pass) => {
      await click("Sign out");
      await fill("email", email);
      await fill("password", pass);
      await click("Sign in");
      await p.waitForURL(
        (url) =>
          url.pathname === "/dashboard" || url.pathname.startsWith("/studio"),
      );
    };
    const done = async () => p.locator(".notice-ok").waitFor();
    await p.getByText("Workspace").click();
    await summary("Post a gig");
    await fill("title", "Campus poster");
    await fill("brief", "Make a welcome poster for the café");
    await fill("criteria", "Use our logo");
    await fill("skills", "canva");
    await fill("rupees", "500");
    await fill("minutes", "45");
    await click("Publish gig");
    await done();
    await p.locator("summary").filter({ hasText: "Campus poster" }).waitFor();
    await preview("hiring");
    await studio("plans");
    await fill("brief", "Design a poster and write social media captions");
    await fill("budget", "500");
    await click("Create draft");
    await done();
    await p.locator("summary").first().click();
    await preview("planner");
    await click("Publish tasks");
    await visible("Publish tasks · Done");
    await studio("radar");
    await summary("Post a local request");
    await fill("area", "campus");
    await fill("skill", "canva");
    await fill("observation", "We need a campus menu for our café.");
    await click("Publish request");
    await done();
    for (const key of ["talent", "services", "radar", "inbox"])
      await studio(key);
    await login("asha@example.com", "Example-pass-78");
    await p.getByRole("link", { name: "Studio" }).click();
    await visible("Practice");
    await preview("passport");
    await summary("Add portfolio");
    await fill("title", "Cafe launch");
    await fill("skill", "canva");
    await fill("url", "https://example.com/portfolio");
    await fill("contribution", "I designed the logo and layout in Canva.");
    await click("Submit proof");
    await visible("Submit answers");
    await fill(
      "answer1",
      "I designed the entire poster from the project brief.",
    );
    await fill(
      "answer2",
      "I would compress the images and test the layout on mobile.",
    );
    await click("Submit answers");
    await visible("Waiting for a reviewer.");
    await summary("Choose a practical");
    await p.getByRole("button", { name: "Start challenge" }).first().click();
    await visible("Submit original");
    await fill("url", "https://example.com/original");
    await fill("tools", "Canva");
    await fill("explanation", "I made the layout easy to read on mobile.");
    await click("Submit original");
    await visible("Submit revision");
    await studio("radar");
    await summary("Pitch this business");
    await fill("deliverable", "Menu design");
    await fill("rupees", "300");
    await fill("minutes", "45");
    await click("Draft message");
    await fill("criteria", "One menu");
    await click("Send pitch");
    await done();
    for (const key of ["radar", "services", "saved", "inbox"])
      await studio(key);
    await p.goto(origin + "/discover");
    await p.getByText("Campus poster", { exact: true }).click();
    await click("Send application");
    await visible("Application sent");
    await click("Close");
    await login("cafe@example.com", "Example-pass-79");
    await summary("Campus poster");
    await summary("Applicants");
    await visible("Select student");
    await preview("applicants");
    await click("Select student");
    await done();
    await summary("Campus poster");
    await visible("Activity");
    await summary("Menu design");
    await p.getByText(/Would Menu design/).waitFor();
    await login("asha@example.com", "Example-pass-78");
    await p.getByRole("link", { name: "My work", exact: true }).click();
    await p.getByText("Campus poster", { exact: true }).click();
    await click("Accept terms and start");
    await p.getByLabel("Use our logo").check();
    await fill("url", "https://example.com/approved");
    await fill("note", "Finished the design with the supplied logo.");
    await click("Submit work");
    await visible("Work submitted");
    await click("Close");
    await login("cafe@example.com", "Example-pass-79");
    await summary("Campus poster");
    await click("Approve work");
    await done();
    await summary("Campus poster");
    await click("Simulate payment");
    await visible("Simulate payment · Done");
    await summary("Campus poster");
    await p.getByText(/Simulated receipt/).waitFor();
    await preview("delivery");
    const { hash } = await import("../Backend/app/auth.js");
    await User.create({
      role: "admin",
      name: "Demo Admin",
      email: "admin@example.com",
      hash: await hash("Example-pass-81"),
    });
    await login("admin@example.com", "Example-pass-81");
    await visible("Skill demand");
    await preview("admin");
    await studio("evaluations");
    await p.locator("summary").first().click();
    for (const k of ["quality", "understanding", "adaptation"])
      await fill(k, "4");
    await fill("feedback", "Strong explanation of layout choices.");
    await fill("reason", "Reviewed submitted design.");
    await click("Submit grade");
    await done();
    for (const key of [
      "users",
      "student-cards",
      "gigs",
      "templates",
      "audit",
      "disputes",
    ])
      await studio(key);
    assert.deepEqual(errors, []);
  } catch (e) {
    console.error(
      p.url(),
      errors,
      (await p.locator("body").innerText()).slice(-550),
    );
    throw e;
  }
});
