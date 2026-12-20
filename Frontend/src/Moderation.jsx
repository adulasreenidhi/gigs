import { useState, useEffect } from "react";
import { Action, Data, Fold, date, External, readable } from "./Workbench";
import { session, useAction, label } from "./api";
import { Proof } from "./Skills";
function CardReview({ r }) {
  const [image, set] = useState(""),
    action = useAction(),
    path = "/admin/student-cards/" + r.requestId;
  useEffect(() => {
    if (image) return () => URL.revokeObjectURL(image);
  }, [image]);
  async function view() {
    const res = await fetch(
      (import.meta.env.VITE_API_URL || "/api").replace(/\/$/, "") +
        path +
        "/image",
      { headers: { Authorization: "Bearer " + session() }, cache: "no-store" },
    );
    if (!res.ok) throw Error("This ID is unavailable. Refresh the queue.");
    set(URL.createObjectURL(await res.blob()));
  }
  return (
    <section>
      <h3>
        {r.name} · {r.mode}
      </h3>
      <p>Expires {date(r.expiresAt)}</p>
      {image ? (
        <>
          <img src={image} alt="Private student card" />
          <Action
            fields="institution studentNumber validUntil reason"
            body={{ status: "verified" }}
            path={path + "/decision"}
            confirm="Approve this student ID?"
          >
            Approve ID
          </Action>
          {["needs_info", "rejected"].map((status) => (
            <Fold key={status} title={readable(status)}>
              <Action
                path={path + "/decision"}
                body={{ status }}
                fields="reason"
              >
                Record decision
              </Action>
            </Fold>
          ))}
        </>
      ) : (
        <button
          className="line-act"
          disabled={action.busy}
          onClick={() => action.run(view)}
        >
          Review private ID
        </button>
      )}
      {action.error && <p role="alert">{action.error}</p>}
    </section>
  );
}
function Analytics() {
  return (
    <Data path="/admin/analytics">
      {(d) => (
        <>
          <div className="stats">
            {[
              ["Paid in demo", "₹" + d.earnings.totalPaid],
              ["Earners", d.earnings.earners],
              ["First ₹500", d.earnings.first500],
              ["Repeat hires", d.rehires],
            ].map(([k, v]) => (
              <div key={k}>
                {k}
                <strong>{v}</strong>
              </div>
            ))}
          </div>
          {["users", "gigs", "evaluations"].map((k) => (
            <section key={k}>
              <h3>{label(k)}</h3>
              <p>
                {Object.entries(d[k])
                  .map(([n, v]) => readable(n) + " " + v)
                  .join(" · ") || "No activity"}
              </p>
            </section>
          ))}
          <h2>Skill demand</h2>
          {d.skills.map((r) => (
            <p key={r.skill}>
              {label(r.skill)} · {r.active} open · ₹{r.median} median
            </p>
          ))}
        </>
      )}
    </Data>
  );
}
export default function Moderation({ tab }) {
  const [filter, set] = useState(false);
  if (tab === "analytics") return <Analytics />;
  const path = "/admin/" + tab;
  const options = {
    users: ["Pending businesses", "?pending=true"],
    gigs: ["Reported only", "?reported=true"],
    evaluations: ["Appeals", "?status=appealed"],
  }[tab];
  return (
    <>
      {options && (
        <label className="flag">
          <input
            type="checkbox"
            checked={filter}
            onChange={(e) => set(e.target.checked)}
          />
          {options[0]}
        </label>
      )}
      {tab === "templates" && (
        <Fold title="Create or update a template">
          <Action
            path={path}
            method="PUT"
            fields="skill task offer minutes changes steps reason"
          >
            Save template
          </Action>
        </Fold>
      )}
      <Data
        key={String(filter)}
        path={path + (filter && options ? options[1] : "")}
        paged={tab === "audit" ? 20 : tab === "templates" ? false : 12}
      >
        {(rows) =>
          rows.map((r, i) => {
            const url = path + "/" + r._id;
            if (tab === "student-cards")
              return <CardReview key={r.requestId} r={r} />;
            if (tab === "audit")
              return (
                <section key={i}>
                  <h3>
                    {readable(r.event.action)} · {r.kind}
                  </h3>
                  <p>
                    {date(r.event.at)} · {r.event.reason}
                  </p>
                  <small>
                    Actor {r.event.actor} · Target {r.target}
                  </small>
                </section>
              );
            if (tab === "templates")
              return (
                <Fold key={r.skill} title={label(r.skill)}>
                  <Action
                    path={path}
                    method="PUT"
                    fields="skill task offer minutes changes steps reason"
                    values={r}
                  >
                    Save changes
                  </Action>
                </Fold>
              );
            if (tab === "users")
              return (
                <Fold
                  key={r._id}
                  title={
                    r.name +
                    " · " +
                    r.role +
                    (r.suspended ? " · Suspended" : "")
                  }
                >
                  <p>
                    {r.email} · {r.mobileMode || "No phone confirmation"}
                  </p>
                  {r.business?.category && (
                    <>
                      <p>
                        {r.business.category} · {r.business.city} ·{" "}
                        {r.business.contact} · {r.business.status}
                      </p>
                      <External url={r.business.website}>
                        Visit website ↗
                      </External>
                      {r.business.status === "pending" && (
                        <Action
                          path={url + "/verify"}
                          fields="status reason"
                          confirm="Record business decision?"
                        >
                          Review business
                        </Action>
                      )}
                    </>
                  )}
                  <Action
                    method="PUT"
                    body={{ suspended: !r.suspended }}
                    fields="reason"
                    path={url + "/status"}
                    confirm="Change account access?"
                  >
                    {r.suspended ? "Restore account" : "Suspend account"}
                  </Action>
                </Fold>
              );
            if (tab === "gigs")
              return (
                <Fold key={r._id} title={r.title + " · " + r.stage}>
                  <p>
                    {r.company} · ₹{r.rupees}
                  </p>
                  <p>{r.brief}</p>
                  {r.reports?.map((report, j) => (
                    <p key={j}>Report · {report.reason}</p>
                  ))}
                  <Action
                    path={url + "/status"}
                    method="PUT"
                    fields="reason"
                    body={{ hidden: r.stage === "open" }}
                  >
                    {r.stage === "open" ? "Hide gig" : "Restore gig"}
                  </Action>
                </Fold>
              );
            if (tab === "evaluations")
              return (
                <Fold key={r._id} title={label(r.skill) + " · " + r.kind}>
                  <Proof proof={r.proof} />
                  {r.questions.map((q, j) => (
                    <section key={j}>
                      <h4>{q}</h4>
                      <p>{r.answers[j]}</p>
                    </section>
                  ))}
                  {r.appeal && (
                    <p>
                      Appeal · {r.appeal} · Original feedback: {r.feedback}
                    </p>
                  )}
                  <p>Score each category from 1 to 5.</p>
                  <Action
                    path={url + "/grade"}
                    fields="quality understanding adaptation feedback reason"
                  >
                    Submit grade
                  </Action>
                </Fold>
              );
            if (tab === "disputes")
              return (
                <Fold key={r._id} title={r.title + " · ₹" + r.rupees}>
                  <p>{r.agreement?.brief}</p>
                  <p>{r.criteria.join(" · ")}</p>
                  {r.history.map((h, j) => (
                    <p key={j}>
                      {h.stage} · {h.note} <External url={h.url} />
                    </p>
                  ))}
                  {r.disputes.at(-1).entries.map((e) => (
                    <p key={e._id}>
                      {e.author} · {e.note} · {e.proposal}{" "}
                      <External url={e.url} />
                    </p>
                  ))}
                  <p>{r.disputes.at(-1).escalation}</p>
                  <Action
                    path={url + "/resolve"}
                    fields="outcome reason"
                    confirm="Finalize this decision?"
                  >
                    Resolve dispute
                  </Action>
                </Fold>
              );
          })
        }
      </Data>
    </>
  );
}
