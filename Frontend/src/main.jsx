import React, { useState, useEffect, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Routes,
  Route,
  Link,
  Navigate,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  Menu,
  X,
  Plus,
  Minus,
  PenTool,
  PenLine,
  Clapperboard,
  CodeXml,
  MapPin,
} from "lucide-react";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "./style.css";
import { Deck } from "./Passport";
import { session, api } from "./api";

const StudentHub = lazy(() => import("./StudentHub"));
const Studio = lazy(() => import("./Studio"));
const Access = lazy(() => import("./Access"));
import { Logo } from "./Logo";
function Header({ user }) {
  const [open, set] = useState(false);
  const close = () => set(false);
  const nav = (
    <>
      <a href="#how" onClick={close}>
        How it works
      </a>
      <a href="#gigs" onClick={close}>
        Explore gigs
      </a>
      <a href="#recruiters" onClick={close}>
        For recruiters
      </a>
    </>
  );
  return (
    <header
      className="header"
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
      }}
    >
      <div className="container top">
        <Logo />
        <nav>{nav}</nav>
        <div className="actions">
          {!user && (
            <Link className="login" to="/login">
              Sign in
            </Link>
          )}
          <Link
            className="btn small"
            to={
              user?.role === "student"
                ? "/dashboard"
                : user
                  ? "/account"
                  : "/signup"
            }
          >
            {user?.role === "student"
              ? "Dashboard"
              : user
                ? "My account"
                : "Get started"}
          </Link>
          <button
            className="menu"
            aria-label="Menu"
            aria-expanded={open}
            onClick={() => set(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
      {open && (
        <nav className="drawer">
          {nav}
          {!user && <Link to="/login">Sign in</Link>}
        </nav>
      )}
    </header>
  );
}
const examples = [
  [
    PenTool,
    "Design a chai poster",
    "Canva",
    200,
    "35 min",
    "Create a square poster for ₹30 masala chai. Include the café name and price.",
    "Instant claim",
  ],
  [
    PenLine,
    "Write launch captions",
    "Writing",
    300,
    "45 min",
    "Write three original captions announcing Friday’s launch. Include the time and location.",
    "Apply",
  ],
  [
    Clapperboard,
    "Edit a launch reel",
    "Video editing",
    500,
    "90 min",
    "Turn supplied café clips into a captioned, 15-second vertical video.",
    "Apply",
  ],
  [
    CodeXml,
    "Build a menu filter",
    "React",
    1200,
    "160 min",
    "Build a filter for dietary preferences and categories, with an empty state.",
    "Apply",
  ],
];
function Landing({ user }) {
  const [gig, show] = useState(-1);
  const dest =
    user?.role === "student" ? "/dashboard" : user ? "/account" : "/signup";
  return (
    <>
      <Header user={user} />
      <main>
        <section className="hero">
          <div className="intro">
            <h1>Your skills. Your first ₹500.</h1>
            <p>
              Build your Skill Passport, find work that fits, and get paid for
              what you do best.
            </p>
          </div>
          <Deck />
          <div className="herocta">
            <Link to={dest} className="btn">
              {user?.role === "student"
                ? "View dashboard"
                : user
                  ? "View my account"
                  : "Create my passport"}
            </Link>
            <a className="secondary" href="#gigs">
              Explore gigs
            </a>
          </div>
        </section>
        <section className="container block" id="how">
          <div className="sectiontop">
            <h2>From your first skill to your first payment.</h2>
          </div>
          <ol className="steps">
            {[
              [
                "Assess",
                "Bring a college project or try a short challenge. Show what you’ve made on your Skill Passport.",
              ],
              [
                "Connect",
                "Pick a gig that fits your schedule or pitch a local business with an idea of your own.",
              ],
              [
                "Earn",
                "Agree on the work and price, submit it, then follow your payment from approval to receipt.",
              ],
            ].map(([t, d]) => (
              <li key={t}>
                <h3>{t}</h3>
                <p>{d}</p>
              </li>
            ))}
          </ol>
        </section>
        <section id="gigs" className="examples">
          <div className="container block">
            <div className="sectiontop">
              <h2>What would you do?</h2>
              <p>
                <MapPin size={17} /> Sample briefs from a campus café. Payouts
                are examples.
              </p>
            </div>
            {examples.map(
              ([Icon, title, skill, price, time, desc, mode], i) => (
                <div className="example" key={title}>
                  <button
                    aria-expanded={gig === i}
                    onClick={() => show(gig === i ? -1 : i)}
                  >
                    <span className="icon">
                      <Icon />
                    </span>
                    <span className="topic">
                      {title}
                      <small>
                        <span>{skill}</span>
                        <span>{time}</span>
                        <span>{mode}</span>
                      </small>
                    </span>
                    <b>₹{price.toLocaleString("en-IN")}</b>
                    {gig === i ? <Minus /> : <Plus />}
                  </button>
                  {gig === i && (
                    <div className="brief">
                      <p>{desc}</p>
                      <Link to={dest}>
                        {user?.role === "student"
                          ? "View dashboard"
                          : user
                            ? "View my account"
                            : "Build my profile"}
                      </Link>
                    </div>
                  )}
                </div>
              ),
            )}
          </div>
        </section>
        <section id="recruiters" className="hiring">
          <div className="container block">
            <h2>Find the student for the job.</h2>
            <p>
              Describe your project, split it into paid tasks, and review
              student work before inviting someone.
            </p>
            <Link
              className="btn"
              to={user ? "/account" : "/signup?role=recruiter"}
            >
              {user ? "View account" : "Hire a student"}
            </Link>
          </div>
        </section>
      </main>
      <footer className="container">
        <Logo />
        <span>Hackathon demo · Payments are simulated</span>
        <a href="#how">How it works</a>
      </footer>
    </>
  );
}
function App() {
  const [user, setUser] = useState(null),
    [loading, setLoading] = useState(!!session()),
    [err, setErr] = useState("");
  const location = useLocation(),
    navigate = useNavigate();
  function logout() {
    setErr("");
    session(null);
    setUser(null);
    navigate("/login", { replace: true });
  }
  async function refresh() {
    setErr("");
    try {
      if (session()) setUser(await api("/me"));
    } catch (e) {
      if (session()) setErr(e.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    refresh();
    window.addEventListener("signedout", logout);
    return () => window.removeEventListener("signedout", logout);
  }, []);
  useEffect(() => {
    if (!location.hash) window.scrollTo(0, 0);
    else
      requestAnimationFrame(() =>
        document.getElementById(location.hash.slice(1))?.scrollIntoView(),
      );
  }, [location.pathname, location.hash, loading]);
  if (loading) return <p className="waiting">Opening your account…</p>;
  if (err)
    return (
      <div className="waiting" role="alert">
        {err} <button onClick={refresh}>Retry</button>{" "}
        <button onClick={logout}>Sign out</button>
      </div>
    );
  const content = (
    <Suspense fallback={<p className="waiting">Loading…</p>}>
      {user && (
        <Link
          className="hub-return"
          to={user.role === "student" ? "/dashboard" : "/studio"}
        >
          {user.role === "student" ? "Dashboard" : "Workspace"}
        </Link>
      )}
      <Access user={user} setUser={setUser} logout={logout} />
    </Suspense>
  );
  return (
    <Routes>
      <Route path="/" element={<Landing user={user} />} />
      {["/login", "/signup"].map((p) => (
        <Route
          key={p}
          path={p}
          element={
            user ? (
              <Navigate
                replace
                to={
                  p === "/signup"
                    ? "/setup"
                    : user.role === "student"
                      ? "/dashboard"
                      : "/studio"
                }
              />
            ) : (
              content
            )
          }
        />
      ))}
      {["/setup", "/verify", "/account"].map((p) => (
        <Route
          key={p}
          path={p}
          element={user ? content : <Navigate replace to="/login" />}
        />
      ))}
      {["/dashboard", "/discover", "/work"].map((path) => (
        <Route
          key={path}
          path={path}
          element={
            user?.role === "student" ? (
              <Suspense fallback={<p className="waiting">Loading…</p>}>
                <StudentHub user={user} logout={logout} />
              </Suspense>
            ) : (
              <Navigate replace to={user ? "/account" : "/login"} />
            )
          }
        />
      ))}
      <Route
        path="/studio/:tab?"
        element={
          user ? (
            <Suspense fallback={<p className="waiting">Loading…</p>}>
              <Studio user={user} logout={logout} />
            </Suspense>
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />
      <Route path="*" element={<Navigate replace to="/" />} />
    </Routes>
  );
}
createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
);
