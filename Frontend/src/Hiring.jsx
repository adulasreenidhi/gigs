import { useState } from "react";
import {
  Action,
  Data,
  Fold,
  External,
  DeliveryTools,
  Team,
  scope,
  readable,
  date,
} from "./Workbench";
import { money } from "./gigFormat";
import { label } from "./api";
import { MyPassport } from "./Passport";
import { Proof } from "./Skills";

function Candidate({ c, path, application }) {
  return (
    <section>
      <h3>
        {c.card.name} · {c.score}% fit
      </h3>
      <p>
        {c.card.rating ?? "Unrated"} {c.card.rating && "/ 5"} · {c.card.minutes}{" "}
        min available {c.firstChance && "· First paid gig opportunity"}
      </p>
      <p>
        Matches · {c.exact.map(label).join(", ") || "No exact matches"}{" "}
        {c.missing.length > 0 && " / Missing " + c.missing.join(", ")}
      </p>
      {application?.note && <blockquote>{application.note}</blockquote>}
      {c.card.work.map((w, i) => (
        <p key={i}>{w.title}</p>
      ))}
      {application ? (
        <>
          <Action
            primary
            path={path + "select"}
            body={{ studentId: c.student }}
            confirm={"Assign this gig to " + c.card.name + "?"}
          >
            Select student
          </Action>
          <Action path={"/talent/" + c.student} method="PUT">
            Save student
          </Action>
          <Fold title="Open applicant passport">
            <Data path={path + "applicants/" + c.student + "/passport"}>
              {(p) => (
                <>
                  <MyPassport card={p.card} />
                  {p.portfolio.map((v, i) => (
                    <Proof proof={v} key={i} />
                  ))}
                  {p.practice.map((a) => (
                    <Proof proof={a} key={a._id} />
                  ))}
                </>
              )}
            </Data>
          </Fold>
        </>
      ) : c.invited ? (
        <p>Invited</p>
      ) : (
        <Action path={path + "invite"} body={{ student: c.student }}>
          Invite to apply
        </Action>
      )}
      <Fold title="Offer a paid trial">
        <Action
          path={path + "trial"}
          fields={scope}
          body={{ student: c.student }}
        >
          Send trial
        </Action>
      </Fold>
    </section>
  );
}
function Applicants({ path }) {
  const [ids, set] = useState([]),
    [comparison, compare] = useState([]);
  return (
    <Data
      path={path + "applicants"}
      paged={12}
      empty="No applicants yet. Try inviting a recommended student."
    >
      {(rows) => (
        <>
          {rows.map((a) => (
            <div key={a.student}>
              <label className="flag">
                <input
                  type="checkbox"
                  checked={ids.includes(a.student)}
                  disabled={ids.length >= 4 && !ids.includes(a.student)}
                  onChange={(e) => {
                    compare([]);
                    set(
                      e.target.checked
                        ? [...ids, a.student]
                        : ids.filter((id) => id !== a.student),
                    );
                  }}
                />
                Compare {a.person.name}
              </label>
              <Candidate path={path} c={a.recommendation} application={a} />
            </div>
          ))}
          {ids.length > 1 && (
            <Action
              path={path + "compare"}
              body={{ students: ids }}
              onDone={compare}
            >
              Compare selected
            </Action>
          )}
          {comparison.map((c) => (
            <section key={c.student}>
              <h4>
                {c.card.name} · {c.score}%
              </h4>
              <p>
                {Object.entries(c.factors)
                  .map(([k, v]) => readable(k) + " " + v + "%")
                  .join(" · ")}
              </p>
            </section>
          ))}
        </>
      )}
    </Data>
  );
}
function Job({ g, user }) {
  const path = "/gigs/" + g._id + "/";
  const [first, toggle] = useState(false);
  const delivery = [
    "assigned",
    "submitted",
    "revision",
    "approved",
    "disputed",
  ].includes(g.stage);
  const work = g.history?.filter((h) => h.stage === "submitted").at(-1);
  return (
    <>
      <p>{g.brief}</p>
      <p>
        {g.skills.join(", ")} · {g.minutes} min · {g.deliveryHours}h delivery ·{" "}
        {g.revisionLimit} revisions
      </p>
      <ul>
        {g.criteria.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      {g.dueAt && <p>Due {date(g.dueAt)}</p>}
      {g.stage === "open" && (
        <>
          {g.mode === "apply" && (
            <Fold title={"Applicants (" + g.count + ")"}>
              <Applicants path={path} />
            </Fold>
          )}
          <Fold title="Recommended students">
            <label className="flag">
              <input
                type="checkbox"
                checked={first}
                onChange={(e) => toggle(e.target.checked)}
              />
              Prioritize first paid gigs only
            </label>
            <Data
              key={String(first)}
              path={path + "recommendations?firstChance=" + first}
              paged={12}
              empty="No discoverable students match this search."
            >
              {(rows) =>
                rows.map((c) => <Candidate key={c.student} path={path} c={c} />)
              }
            </Data>
          </Fold>
          {g.teamId && <Team id={g.teamId} />}
        </>
      )}
      {g.stage === "pitched" && (
        <>
          <Data path={path + "applicants"}>
            {(rows) =>
              rows.map((a) => (
                <section key={a.student}>
                  <h3>{a.person.name}</h3>
                  <p>{a.note}</p>
                </section>
              ))
            }
          </Data>
          {["accept", "decline"].map((a) => (
            <Action
              key={a}
              confirm={label(a) + " this pitch?"}
              path={"/pitches/" + g._id + "/" + a}
            >
              {label(a)} pitch
            </Action>
          ))}
        </>
      )}
      {g.stage === "submitted" && (
        <section>
          <h3>Review delivery</h3>
          <p>{work?.note}</p>
          <External url={work?.url}>Open submission ↗</External>
          <Action
            path={path + "approve"}
            primary
            confirm="Approve this delivery for simulated payment?"
          >
            Approve work
          </Action>
          <Fold title="Ask for changes">
            <Action path={path + "revise"} fields="note">
              Request revision
            </Action>
          </Fold>
        </section>
      )}
      {g.payment === "demo_pending" && g.stage === "approved" && (
        <Action
          path={path + "settle"}
          primary
          confirm="Issue a simulated payout?"
        >
          Simulate payment
        </Action>
      )}
      {g.payment === "demo_paid" && (
        <Fold title="Hire again">
          <Action path={path + "rehire"} fields={scope} values={g}>
            Send offer
          </Action>
        </Fold>
      )}
      {delivery && <DeliveryTools g={g} user={user} />}
    </>
  );
}
export function Hiring({ user }) {
  return (
    <>
      <p>Review applicants, confirm deliverables and track payments.</p>
      <Fold title="Post a gig">
        <Action path="/gigs" fields={scope + " mode"}>
          Publish gig
        </Action>
      </Fold>
      <Data
        path="/work"
        paged={12}
        empty="Your published gigs and incoming pitches will appear here."
      >
        {(rows) =>
          rows.map((g) => (
            <Fold
              key={g._id}
              title={
                g.title +
                " · " +
                money(g.rupees) +
                " · " +
                (g.payment === "demo_paid" ? "Paid" : readable(g.stage))
              }
            >
              <Job g={g} user={user} />
            </Fold>
          ))
        }
      </Data>
    </>
  );
}
function Draft({ plan }) {
  const [tasks, set] = useState(plan.tasks);
  return (
    <Fold title={plan.brief + " · " + money(plan.budget)}>
      {tasks.map((t, i) => (
        <section key={i}>
          <h3>
            {t.title} · {money(t.rupees)}
          </h3>
          <p>{t.brief}</p>
          <p>{t.criteria.join(" · ")}</p>
          <p>
            {t.minutes} min · {t.mode}
          </p>
          {!plan.approvedAt && (
            <label>
              Skills
              <input
                value={t.skills.join(",")}
                onChange={(e) =>
                  set(
                    tasks.map((v, j) =>
                      j === i ? { ...v, skills: e.target.value.split(",") } : v,
                    ),
                  )
                }
              />
            </label>
          )}
        </section>
      ))}
      {plan.approvedAt ? (
        tasks.length > 1 ? (
          <Team id={plan._id} />
        ) : (
          <p>Published</p>
        )
      ) : (
        <Action
          path={"/plans/" + plan._id + "/publish"}
          primary
          body={{ confirm: true, tasks }}
          confirm="Publish all these tasks?"
        >
          Publish tasks
        </Action>
      )}
    </Fold>
  );
}
export function Plans() {
  return (
    <>
      <p>
        Split a project into paid tasks. Review the breakdown and replace any
        general skills before publishing.
      </p>
      <Action path="/plans" fields="brief budget useAI">
        Create draft
      </Action>
      <Data path="/plans" paged={12}>
        {(rows) => rows.map((p) => <Draft key={p._id} plan={p} />)}
      </Data>
    </>
  );
}
export function Talent() {
  return (
    <Data
      path="/talent"
      paged={12}
      empty="Save an applicant or service provider to invite them again."
    >
      {(rows) =>
        rows.map((p) => (
          <section key={p._id}>
            <h3>{p.name}</h3>
            <p>
              {p.skills.join(", ")} · {p.minutes} min
            </p>
            <Action path={"/talent/" + p._id} method="DELETE">
              Remove
            </Action>
            <Fold title="Invite to a gig">
              <Action path={"/talent/" + p._id + "/invite"} fields={scope}>
                Send invitation
              </Action>
            </Fold>
          </section>
        ))
      }
    </Data>
  );
}
