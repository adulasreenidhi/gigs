import { useState } from "react";
import {
  Link,
  NavLink,
  useParams,
  Navigate,
  useNavigate,
} from "react-router-dom";
import { LogOut, RefreshCw } from "lucide-react";
import { Logo } from "./Logo";
import { Action, Data, Sync } from "./Workbench";
import Skills from "./Skills";
import { Radar, Services, Inbox } from "./Market";
import { Hiring, Plans, Talent } from "./Hiring";
import Moderation from "./Moderation";
import GigDialog from "./GigDialog";
import "./hub.css";
import "./studio.css";

const tabs = {
  student: {
    skills: "Skill Passport",
    radar: "Local opportunities",
    services: "My services",
    saved: "Saved gigs",
    inbox: "Inbox",
  },
  recruiter: {
    hiring: "Hiring",
    plans: "Project planner",
    services: "Student services",
    talent: "Saved talent",
    radar: "Local requests",
    inbox: "Inbox",
  },
  admin: {
    analytics: "Overview",
    "student-cards": "Student IDs",
    users: "Accounts",
    gigs: "Gig moderation",
    evaluations: "Assessments",
    disputes: "Disputes",
    templates: "Challenges",
    audit: "Audit log",
  },
};
function Saved({ open }) {
  return (
    <Data
      path="/saved"
      paged={12}
      empty="Save a gig from its brief to revisit it here."
    >
      {(rows) =>
        rows.map((g) => (
          <section key={g._id}>
            <h3>
              {g.title} · ₹{g.rupees}
            </h3>
            <p>
              {g.company} · {g.stage}
            </p>
            {g.stage === "open" && (
              <button className="line-act" onClick={() => open(g._id)}>
                View gig
              </button>
            )}
            <Action path={"/saved/" + g._id} method="DELETE">
              Remove
            </Action>
          </section>
        ))
      }
    </Data>
  );
}
export default function Studio({ user, logout }) {
  const go = useNavigate(),
    { tab } = useParams(),
    sections = tabs[user.role],
    student = user.role === "student";
  const [version, bump] = useState(0),
    [notice, say] = useState(""),
    [id, open] = useState(null);
  function sync(text) {
    say(text || "");
    bump((n) => n + 1);
  }
  if (!Object.hasOwn(sections, tab))
    return <Navigate replace to={"/studio/" + Object.keys(sections)[0]} />;
  const Page =
    user.role === "admin"
      ? Moderation
      : {
          skills: Skills,
          hiring: Hiring,
          plans: Plans,
          services: Services,
          radar: Radar,
          saved: Saved,
          inbox: Inbox,
          talent: Talent,
        }[tab];
  return (
    <div className="hub studio">
      <header>
        <div className="hub-width">
          <Logo />
          <div className="who">
            {student && <Link to="/dashboard">Dashboard</Link>}
            <Link to="/account">My account</Link>
            <button aria-label="Sign out" onClick={logout}>
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </header>
      <main className="hub-width desk">
        <aside>
          <strong>{user.name}</strong>
          <p>{user.role} · Demo</p>
          <nav>
            {Object.entries(sections).map(([key, name]) => (
              <NavLink to={"/studio/" + key} key={key} onClick={() => say("")}>
                {name}
              </NavLink>
            ))}
          </nav>
          <select
            value={tab}
            aria-label="Workspace section"
            onChange={(e) => {
              say("");
              go("/studio/" + e.target.value);
            }}
          >
            {Object.entries(sections).map(([k, n]) => (
              <option key={k} value={k}>
                {n}
              </option>
            ))}
          </select>
          <small>Payments are simulated.</small>
        </aside>
        <div className="panel">
          <div className="bar">
            <h1>{sections[tab]}</h1>
            <button aria-label="Refresh" onClick={() => sync()}>
              <RefreshCw size={18} />
            </button>
          </div>
          {notice && (
            <p role="status" className="notice-ok">
              {notice}
            </p>
          )}
          <Sync.Provider value={sync}>
            <Page key={tab + version} {...{ tab, student, user, open }} />
          </Sync.Provider>
        </div>
      </main>
      {id && (
        <GigDialog user={user} id={id} close={() => open(null)} update={sync} />
      )}
    </div>
  );
}
