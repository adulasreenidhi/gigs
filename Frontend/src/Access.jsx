import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Eye, EyeOff, Check } from "lucide-react";
import { Logo } from "./Logo";
import { api, session, useAction, useData, label } from "./api";
import { MyPassport } from "./Passport";
import Verify from "./Verify";
import "./access.css";

import { Pending, Submit } from "./Fields";
function Auth({ signup, setUser }) {
  const [role, choose] = useState(
    new URLSearchParams(location.search).get("role") === "recruiter"
      ? "recruiter"
      : "student",
  );
  const [shown, show] = useState(false),
    action = useAction();
  function submit(e) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    action.run(async () => {
      const { token } = await api(
        signup ? "/auth/register" : "/auth/login",
        signup ? { ...fields, role } : fields,
      );
      session(token);
      try {
        setUser(await api("/me"));
      } catch {
        session(null);
        throw Error(
          "Account opened, but your profile could not load. Please sign in again.",
        );
      }
    });
  }
  return (
    <form onSubmit={submit}>
      <span className="kicker">{signup ? "Join st. Gigs" : "Sign in"}</span>
      <h1>
        {signup ? (
          <>
            Create your <em>account.</em>
          </>
        ) : (
          <>
            Welcome <em>back.</em>
          </>
        )}
      </h1>
      {signup && (
        <>
          <div className="tabs">
            {["student", "recruiter"].map((r) => (
              <button
                type="button"
                key={r}
                aria-pressed={r === role}
                onClick={() => choose(r)}
              >
                {label(r)}
              </button>
            ))}
          </div>
          <label>
            {role === "student" ? "Full name" : "Business name"}
            <input
              name="name"
              autoComplete={role === "student" ? "name" : "organization"}
              maxLength={80}
              required
            />
          </label>
        </>
      )}
      <label>
        Email address
        <input type="email" name="email" autoComplete="email" required />
      </label>
      <label htmlFor="pass">Password</label>
      <div className="password">
        <input
          id="pass"
          name="password"
          autoComplete={signup ? "new-password" : "current-password"}
          type={shown ? "text" : "password"}
          minLength={10}
          maxLength={128}
          placeholder={signup ? "At least 10 characters" : ""}
          required
        />
        <button
          type="button"
          aria-label={shown ? "Hide password" : "Show password"}
          onClick={() => show(!shown)}
        >
          {shown ? <EyeOff size={19} /> : <Eye size={19} />}
        </button>
      </div>
      <Submit action={action}>{signup ? "Create account" : "Sign in"}</Submit>
      <p className="footnote">
        {signup ? "Already registered?" : "New to st. Gigs?"}{" "}
        <Link to={signup ? "/login" : "/signup"}>
          {signup ? "Sign in" : "Create account"}
        </Link>
      </p>
    </form>
  );
}
function Business({ user, setUser }) {
  const b = user.business || {},
    action = useAction(),
    go = useNavigate();
  function submit(e) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    if (!fields.website) delete fields.website;
    action.run(async () => {
      const business = await api("/me/business", fields, "PUT");
      setUser({ ...user, business });
      go("/verify");
    });
  }
  return (
    <form onSubmit={submit}>
      <span className="kicker">Recruiter · 01 / 02</span>
      <h1>
        About <em>{user.name}</em>
      </h1>
      <p>
        {b.status
          ? "Saving these details restarts business review."
          : "Our team will review these details to confirm your business."}
      </p>
      {["category", "city", "contact", "website"].map((k, i) => (
        <label key={k}>
          {["Industry", "City", "Business email", "Website (optional)"][i]}
          <input
            name={k}
            type={["text", "text", "email", "url"][i]}
            placeholder={["Café", "Pune", "hello@example.com", "https://"][i]}
            defaultValue={b[k] || (i === 2 ? user.email : "")}
            required={i !== 3}
            maxLength={i < 2 ? 80 : i === 2 ? 254 : 1500}
          />
        </label>
      ))}
      <Submit action={action}>Submit for review</Submit>
    </form>
  );
}
function Demand({ user, setUser }) {
  const request = useData("/skills/demand"),
    action = useAction(),
    go = useNavigate();
  return (
    <>
      <span className="kicker">Start from scratch</span>
      <h1>
        Learn a <em>skill.</em>
      </h1>
      <p>
        Based on open gigs on this platform. Choose one skill to save a practice
        plan. This replaces any previous plan.
      </p>
      {!request.data ? (
        <Pending request={request} />
      ) : request.data.recommendations.length ? (
        request.data.recommendations.map((r) => (
          <button
            key={r.skill}
            className="pick"
            disabled={action.busy}
            onClick={() =>
              action.run(async () => {
                const learning = await api(
                  "/me/learning",
                  { skill: r.skill },
                  "PUT",
                );
                setUser({ ...user, learning });
                go("/verify");
              })
            }
          >
            <strong>
              {label(r.skill)} <ArrowRight size={17} />
            </strong>
            {r.active} open · {r.beginner} beginner-friendly · ₹{r.median}{" "}
            median pay<p>{r.plan.steps[0]}</p>
          </button>
        ))
      ) : (
        <p>No new skills in open gigs right now. Check back later.</p>
      )}
      {action.error && <p role="alert">{action.error}</p>}
      <Link className="inklink" to="/verify">
        Continue without changing my plan
      </Link>
    </>
  );
}
function Student({ user, setUser }) {
  const [skills, set] = useState(user.skills || []),
    [extra, add] = useState(""),
    [matches, suggest] = useState(null),
    [learning, learn] = useState(false);
  const action = useAction(),
    search = useAction(),
    go = useNavigate();
  if (learning) return <Demand user={user} setUser={setUser} />;
  function toggle(s) {
    set(skills.includes(s) ? skills.filter((x) => x !== s) : [...skills, s]);
  }
  function discover(e) {
    e.preventDefault();
    const activity = e.currentTarget.elements.activity.value;
    search.run(async () =>
      suggest((await api("/skills/discover", { activity })).suggestions),
    );
  }
  function submit(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)),
      plan = !skills.length || e.nativeEvent.submitter?.value === "learn";
    action.run(async () => {
      const updated = await api(
        "/me/profile",
        {
          skills,
          minutes: Number(f.minutes),
          device: f.device,
          discoverable: !!f.visible,
        },
        "PUT",
      );
      setUser(updated);
      if (plan) {
        learn(true);
        window.scrollTo(0, 0);
      } else go("/verify");
    });
  }
  return (
    <>
      <span className="kicker">Student · 01 / 02</span>
      <h1>
        What can you <em>do?</em>
      </h1>
      <p>
        Select skills you already use. Starting from zero? Leave this blank to
        find out what’s in demand.
      </p>
      <div className="picks">
        {[
          ...new Set([
            ...skills,
            ...(matches || []).map((m) => m.skill),
            "canva",
            "video editing",
            "writing",
            "photography",
            "excel",
            "web design",
            "figma",
            "react",
          ]),
        ].map((s) => (
          <button
            key={s}
            aria-pressed={skills.includes(s)}
            onClick={() => toggle(s)}
          >
            {skills.includes(s) && <Check size={14} />}
            {label(s)}
          </button>
        ))}
      </div>
      <form
        className="inline"
        onSubmit={(e) => {
          e.preventDefault();
          const s = extra.trim().toLowerCase();
          if (s && !skills.includes(s)) toggle(s);
          add("");
        }}
      >
        <input
          aria-label="Another skill"
          placeholder="Another skill"
          value={extra}
          maxLength={45}
          onChange={(e) => add(e.target.value)}
        />
        <button className="inklink">Add</button>
      </form>
      <details>
        <summary>Help me identify my skills</summary>
        <form onSubmit={discover}>
          <label>
            Tell us about something you made
            <input
              name="activity"
              placeholder="I designed a fest poster in Canva"
              maxLength={800}
              required
            />
          </label>
          <Submit action={search}>Suggest skills</Submit>
        </form>
        {matches &&
          (matches.length ? (
            matches.map((m) => (
              <button
                key={m.skill}
                className="pick"
                aria-pressed={skills.includes(m.skill)}
                onClick={() => toggle(m.skill)}
              >
                <strong>
                  {label(m.skill)} {skills.includes(m.skill) ? "✓" : "+"}
                </strong>
                {m.offer}
              </button>
            ))
          ) : (
            <p>Try naming a tool or project, or start with a learning plan.</p>
          ))}
      </details>
      <form onSubmit={submit}>
        <div className="pair">
          <label>
            Device
            <select name="device" defaultValue={user.device || "phone"}>
              <option value="phone">Phone</option>
              <option value="computer">Computer</option>
            </select>
          </label>
          <label>
            Minutes per day
            <input
              type="number"
              name="minutes"
              required
              min={5}
              max={1440}
              defaultValue={user.minutes || 60}
            />
          </label>
        </div>
        <label className="tick">
          <input
            type="checkbox"
            name="visible"
            defaultChecked={!!user.discoverable}
          />
          Let recruiters discover my passport
        </label>
        <Submit action={action}>
          {skills.length ? "Save and continue" : "Explore in-demand skills"}
        </Submit>
        {skills.length > 0 && (
          <button className="inklink" value="learn" disabled={action.busy}>
            Save and learn a new skill
          </button>
        )}
      </form>
    </>
  );
}
function Account({ user, setUser }) {
  const student = user.role === "student",
    admin = user.role === "admin",
    plan = user.learning;
  const card = useData(student ? "/me/card" : null),
    status = useData(admin ? null : "/verification"),
    action = useAction();
  return (
    <>
      <span className="kicker">{user.role} account</span>
      <h1>
        Hi, <em>{user.name}.</em>
      </h1>
      {student &&
        (card.data ? (
          <MyPassport card={card.data} />
        ) : (
          <Pending request={card} />
        ))}
      {!admin && (
        <>
          {!status.data ? (
            <Pending request={status} />
          ) : (
            <p>
              {status.data.verified
                ? "Verified"
                : status.data.demoVerified
                  ? "Demo verification complete"
                  : (student ? "Student ID" : "Business review") +
                    " · " +
                    label(status.data.status.replaceAll("_", " "))}
            </p>
          )}
          <Link className="btn" to="/verify">
            View verification <ArrowRight size={18} />
          </Link>
          <Link className="inklink" to="/setup">
            {student ? "Edit skills and preferences" : "Edit business details"}
          </Link>
        </>
      )}
      {plan?.skill && (
        <section className="plan">
          <h3>Practice {label(plan.skill)}</h3>
          {plan.steps.map((s, i) => (
            <label className="tick" key={i}>
              <input
                type="checkbox"
                disabled={action.busy}
                checked={plan.done.includes(i)}
                onChange={() =>
                  action.run(async () => {
                    const done = plan.done.includes(i)
                      ? plan.done.filter((n) => n !== i)
                      : [...plan.done, i];
                    const learning = await api(
                      "/me/learning",
                      { skill: plan.skill, done },
                      "PUT",
                    );
                    setUser({ ...user, learning });
                  })
                }
              />
              {s}
            </label>
          ))}
          {action.error && <p role="alert">{action.error}</p>}
        </section>
      )}
    </>
  );
}
export default function Access({ user, setUser, logout }) {
  const { pathname } = useLocation(),
    props = { user, setUser };
  const Setup = user?.role === "student" ? Student : Business;
  return (
    <div className="access">
      <header className="header">
        <div className="container top">
          <Logo />
          {user ? (
            <button onClick={logout}>Sign out</button>
          ) : (
            <Link to="/">Back home</Link>
          )}
        </div>
      </header>
      <main key={pathname} className="sheet">
        {!user ? (
          <Auth signup={pathname === "/signup"} setUser={setUser} />
        ) : pathname === "/account" || user.role === "admin" ? (
          <Account {...props} />
        ) : (
          <>
            {pathname === "/setup" ? (
              <Setup {...props} />
            ) : (
              <Verify user={user} />
            )}
            <Link className="footnote" to="/account">
              Go to my account
            </Link>
          </>
        )}
      </main>
    </div>
  );
}
