import { useState, useEffect, useMemo } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import {
  Search,
  ArrowUpRight,
  ChevronRight,
  Clock3,
  PenTool,
  FileText,
  CodeXml,
  Film,
  Sheet,
  BriefcaseBusiness,
  RefreshCw,
  LogOut,
} from "lucide-react";
import { Logo } from "./Logo";
import { MyPassport } from "./Passport";
import { api, label, useData } from "./api";
import { Pending } from "./Fields";
import GigDialog from "./GigDialog";
import "./hub.css";

import { money, status } from "./gigFormat";
const icons = {
  canva: PenTool,
  writing: FileText,
  react: CodeXml,
  "web design": CodeXml,
  "video editing": Film,
  excel: Sheet,
};
const mode = (g) => (g.mode === "instant" ? "Instant claim" : "Apply");
function Header({ user, logout }) {
  return (
    <header>
      <div className="hub-width">
        <Logo />
        <nav>
          {[
            ["/dashboard", "Dashboard"],
            ["/discover", "Find gigs"],
            ["/work", "My work"],
            ["/studio/skills", "Studio"],
          ].map(([to, name]) => (
            <NavLink key={to} to={to}>
              {name}
            </NavLink>
          ))}
        </nav>
        <div className="who">
          <Link to="/account" aria-label="My account" title="My account">
            {user.name
              .split(/\s+/)
              .slice(0, 2)
              .map((s) => s[0])
              .join("")
              .toUpperCase()}
          </Link>
          <button onClick={logout} aria-label="Sign out" title="Sign out">
            <LogOut size={19} />
          </button>
        </div>
      </div>
    </header>
  );
}
function Goal({ earn, card }) {
  return (
    <section className="goal">
      <div className="balance">
        {earn.data ? (
          <>
            <h2>
              {earn.data.remaining ? "Your first ₹500" : "First ₹500 reached"}
            </h2>
            <div className="figure">
              {money(Math.min(500, earn.data.paid))} <span>/ ₹500</span>
            </div>
            <progress
              aria-label="Paid toward ₹500"
              max={500}
              value={Math.min(500, earn.data.paid)}
            />
            <div className="ledger">
              <span>
                {earn.data.remaining
                  ? money(earn.data.remaining) + " to go"
                  : "Goal complete"}
              </span>
              <Link to="/work">{money(earn.data.pending)} pending</Link>
            </div>
          </>
        ) : (
          <Pending request={earn} />
        )}
      </div>
      <div className="hero-pass">
        {card.data ? (
          <MyPassport card={card.data} />
        ) : (
          <Pending request={card} />
        )}
      </div>
    </section>
  );
}
function Rows({ gigs, open, work = false }) {
  return gigs.map((g) => {
    const Icon = Object.hasOwn(icons, g.skills[0])
      ? icons[g.skills[0]]
      : BriefcaseBusiness;
    return (
      <button key={g._id} className="job" onClick={() => open(g._id)}>
        <span className="job-icon">
          <Icon size={22} strokeWidth={1.7} />
        </span>
        <span className="job-info">
          <strong>{g.title}</strong>
          <span>
            {g.company} <i /> {g.skills.map(label).join(", ")} <i /> {g.minutes}{" "}
            min
          </span>
        </span>
        <span className="pay">
          <b>{money(g.rupees)}</b>
          <span className={!work && g.mode === "instant" ? "instant" : ""}>
            {work ? status(g) : mode(g)}
          </span>
        </span>
        <ChevronRight size={17} />
      </button>
    );
  });
}
// Among the loaded matches, minimise estimated work time for the remaining goal.
// Each gig can be used once. Keep a partial plan when the goal is out of reach.
export function makePlan(gigs, target) {
  const plans = new Map([[0, { minutes: 0, items: [] }]]);
  for (const g of gigs.filter(
    (g) => g.match.meetsInstantRequirements && g.payment === "demo_funded",
  )) {
    for (const [amount, plan] of [...plans]) {
      const next = Math.min(target, amount + g.rupees),
        minutes = plan.minutes + g.minutes;
      if (minutes < (plans.get(next)?.minutes ?? Infinity))
        plans.set(next, { minutes, items: [...plan.items, g] });
    }
  }
  return plans.get(Math.max(...plans.keys()));
}
function Plan({ earn, gigs, open }) {
  const unconfirmed = earn.inProgress + earn.awaitingReview + earn.pending;
  const target = Math.max(0, earn.remaining - unconfirmed);
  const plan = useMemo(() => makePlan(gigs, target), [gigs, target]);
  const total = plan.items.reduce((n, g) => n + g.rupees, 0);
  return (
    <aside className="route-plan" id="goal-plan">
      <h2>{earn.remaining ? "Your ₹500 plan" : "Goal reached"}</h2>
      {!earn.remaining ? (
        <p>
          Your first ₹500 in simulated payments is complete. See the breakdown
          in My work.
        </p>
      ) : (
        <>
          {unconfirmed > 0 && (
            <p>
              {money(unconfirmed)} in active work and pending payments. This
              hasn’t been paid yet.
            </p>
          )}
          {!target ? (
            <p>
              Finish your current work and check your payments to reach ₹500.
            </p>
          ) : !total ? (
            <p>
              No gigs here fit your current skills and time.{" "}
              <Link to="/setup">Update your skills</Link> or try a learning
              plan.
            </p>
          ) : (
            <>
              <p>
                {total >= target
                  ? "A quick way to cover the remaining " + money(target) + "."
                  : "These matches get you " + money(total) + " closer."}
              </p>
              <ol>
                {plan.items.map((g) => (
                  <li key={g._id}>
                    <button onClick={() => open(g._id)}>
                      {g.title}
                      <span>
                        {mode(g)} · {g.minutes} min
                      </span>
                    </button>
                    <b>{money(g.rupees)}</b>
                  </li>
                ))}
              </ol>
              <div className="sum">
                <span>
                  <Clock3 size={16} /> {plan.minutes} min
                </span>
                <strong>{money(total)}</strong>
              </div>
              <small>
                Estimated work time. Selection and payment aren’t guaranteed.
              </small>
              <button className="btn" onClick={() => open(plan.items[0]._id)}>
                {plan.items.length === 1 ? "View gig" : "View first gig"}
              </button>
            </>
          )}
        </>
      )}
      {!target && (
        <Link className="btn" to="/work">
          View my work
        </Link>
      )}
    </aside>
  );
}
function Feed({ work, home, earn, user, open }) {
  const [query, search] = useState(""),
    [filter, choose] = useState("all"),
    [sort, order] = useState("match");
  const [page, more] = useState(1),
    [rows, set] = useState([]),
    [end, finish] = useState(false);
  const request = useData((work ? "/work" : "/gigs") + "?page=" + page);
  useEffect(() => {
    if (request.data) {
      set((old) => [
        ...new Map([...old, ...request.data].map((g) => [g._id, g])).values(),
      ]);
      finish(request.data.length < 12);
    }
  }, [request.data]);
  const visible = rows.filter((g) => {
    if (
      ![g.company, g.title, ...g.skills]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase())
    )
      return false;
    return (
      filter === "all" ||
      (filter === "beginner" && g.beginner) ||
      (filter === "fits" && g.match.fits) ||
      (filter === "skills" && g.match.exact.length > 0) ||
      filter === g.mode
    );
  });
  if (sort === "pay") visible.sort((a, b) => b.rupees - a.rupees);
  if (sort === "time") visible.sort((a, b) => a.minutes - b.minutes);
  const matches = rows.filter((g) => g.match?.exact.length);
  const featured = matches.length ? matches : rows.filter((g) => g.beginner);
  const list = home ? (featured.length ? featured : rows).slice(0, 5) : visible;
  const moreButton =
    !end &&
    (request.data ? (
      <button className="more" onClick={() => more(page + 1)}>
        Load more
      </button>
    ) : (
      <Pending request={request} />
    ));
  return (
    <div className={home ? "hub-columns" : ""}>
      <div className="feed">
        {home ? (
          <div className="feed-title">
            <h2>
              {matches.length
                ? "Picked for you"
                : featured.length
                  ? "Beginner gigs"
                  : "Open gigs"}
            </h2>
            <Link to="/discover">
              Find all gigs <ArrowUpRight size={17} />
            </Link>
          </div>
        ) : (
          !work && (
            <div className="tools">
              <label>
                <Search size={19} />
                <input
                  type="search"
                  aria-label="Search gigs"
                  placeholder="Search gigs, skills or companies"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
              </label>
              <select
                aria-label="Filter gigs"
                value={filter}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="all">All gigs</option>
                <option value="skills">My skills</option>
                <option value="beginner">Beginner friendly</option>
                <option value="instant">Instant claim</option>
                <option value="fits">Within {user.minutes} min</option>
              </select>
              <select
                aria-label="Sort gigs"
                value={sort}
                onChange={(e) => order(e.target.value)}
              >
                <option value="match">Best match</option>
                <option value="time">Quickest first</option>
                <option value="pay">Highest pay</option>
              </select>
            </div>
          )
        )}
        {!home && !work && !end && rows.length > 0 && (
          <p>
            Searching and sorting {rows.length} loaded gigs. Load more to
            include additional results.
          </p>
        )}
        <Rows gigs={list} open={open} work={work} />
        {!list.length && request.data && (
          <div className="empty">
            {work ? (
              <p>
                No applications yet.{" "}
                <Link to="/discover">Find your first gig</Link>
              </p>
            ) : (
              <p>
                {rows.length
                  ? "No matches in these results."
                  : "No open gigs for your device right now."}{" "}
                <Link to="/setup">Edit preferences</Link>
              </p>
            )}
          </div>
        )}
        {(!home || !rows.length) && moreButton}
        {home && (
          <Link className="edit" to="/setup">
            Edit skills and availability
          </Link>
        )}
      </div>
      {home && earn.data && request.data && (
        <Plan gigs={rows} earn={earn.data} open={open} />
      )}
    </div>
  );
}
export default function StudentHub({ user, logout }) {
  const { pathname } = useLocation(),
    home = pathname === "/dashboard",
    work = pathname === "/work";
  const [id, open] = useState(null),
    [version, refresh] = useState(0);
  const earn = useData(home || work ? "/earnings" : null),
    card = useData(home ? "/me/card" : null);
  function update() {
    refresh((x) => x + 1);
    earn.retry();
    card.retry();
  }
  const e = earn.data;
  return (
    <div className="hub">
      <Header user={user} logout={logout} />
      <main className="hub-width">
        <div className="welcome">
          <div>
            <h1>
              {home
                ? "Hi, " + user.name.split(" ")[0] + "."
                : work
                  ? "My work"
                  : "Find gigs"}
            </h1>
            <p>
              {home
                ? user.skills.length
                  ? user.skills.slice(0, 3).map(label).join(", ") +
                    " · " +
                    user.minutes +
                    " min a day"
                  : "Start with a beginner gig or explore a skill in demand."
                : work
                  ? "Track applications, deadlines and simulated payments."
                  : "Ranked by your skills, available time and past work."}
            </p>
          </div>
          {home ? (
            <Link to="/discover" className="btn">
              Find gigs
            </Link>
          ) : (
            <button className="refresh" onClick={update} aria-label="Refresh">
              <RefreshCw size={19} />
            </button>
          )}
        </div>
        {home && <Goal earn={earn} card={card} />}
        {work &&
          (e ? (
            <div className="totals">
              {[
                ["In progress", e.inProgress],
                ["In review", e.awaitingReview],
                ["Pending", e.pending],
                ["Paid", e.paid],
                ["On hold", e.onHold],
              ].map(([k, n]) => (
                <div key={k}>
                  {k}
                  <strong>{money(n)}</strong>
                </div>
              ))}
            </div>
          ) : (
            <Pending request={earn} />
          ))}
        <div className="demo-note">
          Demo · Payments are simulated
          {home && e && (
            <a className="see-plan" href="#goal-plan">
              View plan
            </a>
          )}
        </div>
        {home && !user.skills.length && (
          <p className="learn-link">
            {user.learning?.skill ? (
              <Link to="/account">
                Continue practicing {label(user.learning.skill)}
              </Link>
            ) : (
              <Link to="/setup">Choose a skill based on demand</Link>
            )}
          </p>
        )}
        <Feed key={pathname + version} {...{ user, work, home, earn, open }} />
      </main>
      {id && (
        <GigDialog
          user={user}
          id={id}
          close={() => open(null)}
          update={update}
        />
      )}
    </div>
  );
}
