import { useState, useEffect, createContext, useContext } from "react";
import { useData, useAction, api, label } from "./api";
import { Pending } from "./Fields";
export const Sync = createContext(() => {});
export function Data({
  path,
  children,
  paged = false,
  empty = "Nothing here yet.",
}) {
  const [page, set] = useState(1);
  const q = useData(
    path + (paged ? (path.includes("?") ? "&" : "?") + "page=" + page : ""),
  );
  const result = q.data;
  if (!result) return <Pending request={q} />;
  const rows = Array.isArray(result) ? result : result.items;
  return (
    <>
      {rows?.length === 0 ? <p className="quiet">{empty}</p> : children(result)}
      {paged && (page > 1 || rows?.length >= paged) && (
        <div className="bar">
          {page > 1 && <button onClick={() => set(page - 1)}>Previous</button>}
          <span>Page {page}</span>
          {rows?.length >= paged && (
            <button onClick={() => set(page + 1)}>Next</button>
          )}
        </div>
      )}
    </>
  );
}
const names = {
  rupees: "Pay (₹)",
  minutes: "Estimated minutes",
  criteria: "Deliverables, one per line",
  skills: "Skills, comma separated",
  url: "Shareable HTTPS link",
  paths: "Repository file paths, one per line (optional)",
  reason: "Reason (at least 5 characters)",
  deliveryHours: "Delivery window in hours",
  revisionLimit: "Maximum revisions",
  useAI: "Allow AI processing when configured",
  explanation: "Explain your work (20+ characters)",
  contribution: "Your contribution (20+ characters)",
  lat: "Latitude",
  lng: "Longitude",
  feedback: "Feedback (10+ characters)",
  studentNumber: "Student number",
  validUntil: "Valid until",
  includeGoogle: "Also search Google Places using these coordinates",
  changes: "Change requests, one per line (at least two)",
  steps: "Five practice steps, one per line",
  budget: "Total budget (₹)",
};
export const readable = (s) =>
  label(s?.replaceAll("_", " ").replace(/([a-z])([A-Z])/g, "$1 $2"));
export const date = (s) => new Date(s).toLocaleString("en-IN");
export const scope =
  "title brief skills criteria rupees minutes deliveryHours revisionLimit beginner device";
const choices = {
  mode: ["apply", "instant"],
  device: ["any", "computer"],
  proposal: ["resume", "approve", "cancel"],
  outcome: ["resume", "approve", "cancel"],
  status: ["verified", "needs_info", "rejected"],
  category: ["cafe", "restaurant", "gym", "clothing_store", "bakery"],
};
const numeric = {
  minutes: [5, 1440],
  rupees: [1, 100000],
  budget: [1, 100000],
  deliveryHours: [1, 720, 48],
  revisionLimit: [0, 5, 2],
  quality: [1, 5],
  understanding: [1, 5],
  adaptation: [1, 5],
  rating: [1, 5],
  lat: [-90, 90],
  lng: [-180, 180],
};
const lists = ["skills", "criteria", "paths", "changes", "steps"];
const flags = ["useAI", "beginner", "includeGoogle"];
function field(k, values) {
  const num = numeric[k],
    flag = flags.includes(k),
    multi =
      (lists.includes(k) && k !== "skills") ||
      [
        "note",
        "message",
        "contribution",
        "explanation",
        "brief",
        "feedback",
        "text",
        "observation",
        "answer1",
        "answer2",
        "reason",
      ].includes(k);
  const value = values[k] ?? num?.[2];
  const props = {
    name: k,
    required: !flag && k !== "paths",
    defaultValue: Array.isArray(value)
      ? value.join(k === "skills" ? ", " : "\n")
      : value,
    minLength: {
      answer1: 20,
      answer2: 20,
      contribution: 20,
      explanation: 20,
      feedback: 10,
      reason: 5,
    }[k],
  };
  return (
    <label key={k} className={flag ? "flag" : multi ? "wide" : ""}>
      {flag && <input type="checkbox" name={k} defaultChecked={!!value} />}
      {values.labels?.[k] || names[k] || readable(k)}
      {flag ? null : choices[k] ? (
        <select {...props}>
          {choices[k].map((c) => (
            <option value={c} key={c}>
              {readable(c)}
            </option>
          ))}
        </select>
      ) : multi ? (
        <textarea rows={3} {...props} />
      ) : (
        <input
          {...props}
          type={
            num
              ? "number"
              : k === "url"
                ? "url"
                : k === "validUntil"
                  ? "date"
                  : "text"
          }
          min={num?.[0]}
          max={num?.[1]}
          step={["lat", "lng"].includes(k) ? "any" : undefined}
          pattern={k === "url" ? "https://.+" : undefined}
        />
      )}
    </label>
  );
}
export function Action({
  path,
  fields = "",
  values = {},
  body = {},
  method = "POST",
  children,
  onDone,
  confirm,
  primary = false,
  transform = (x) => x,
}) {
  const sync = useContext(Sync),
    action = useAction();
  const keys = fields.split(" ").filter(Boolean);
  function submit(e) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    if (confirm && !window.confirm(confirm)) return;
    action.run(async () => {
      const payload = { ...body };
      for (const k of keys) {
        const v = String(data.get(k) || "").trim();
        if (k === "paths" && !v) continue;
        payload[k] = flags.includes(k)
          ? data.has(k)
          : numeric[k]
            ? Number(v)
            : lists.includes(k)
              ? v
                  .split(k === "skills" ? "," : "\n")
                  .map((x) => x.trim())
                  .filter(Boolean)
              : v;
      }
      const response = await api(
        path,
        method === "DELETE" ? undefined : transform(payload),
        method,
      );
      if (onDone) onDone(response, payload);
      else sync(children + " · Done");
    });
  }
  return (
    <form className={fields ? "entry" : "quick"} onSubmit={submit}>
      {keys.map((k) => field(k, values))}
      <button
        className={primary || fields ? "btn" : "line-act"}
        disabled={action.busy}
      >
        {action.busy ? "Working…" : children}
      </button>
      {action.error && <p role="alert">{action.error}</p>}
    </form>
  );
}
export function Fold({ title, children }) {
  const [open, set] = useState(false);
  return (
    <details onToggle={(e) => set(e.currentTarget.open)}>
      <summary>{title}</summary>
      {open && children}
    </details>
  );
}
export function External({ url, children }) {
  return /^https:\/\//i.test(url) ? (
    <a href={url} target="_blank" rel="noreferrer">
      {children || "Open evidence ↗"}
    </a>
  ) : null;
}
export function Team({ id }) {
  return (
    <Fold title="Team board">
      <Data path={"/teams/" + id}>
        {(d) => (
          <>
            {d.tasks.map((t) => (
              <section key={t.id}>
                <h4>
                  {t.title} · {readable(t.status)} {t.mine && " · Yours"}
                </h4>
                {d.notes
                  .filter((n) => n.task === t.id)
                  .map((n, i) => (
                    <p key={i}>
                      {n.name} · {n.text}
                    </p>
                  ))}
                <Action
                  path={"/teams/" + id + "/notes"}
                  fields="text"
                  body={{ task: t.id }}
                >
                  Add team note
                </Action>
              </section>
            ))}
          </>
        )}
      </Data>
    </Fold>
  );
}
export function DeliveryTools({ g, user }) {
  const path = "/gigs/" + g._id + "/";
  return (
    <Data path={path + "delivery"}>
      {(d) => {
        const item = d.disputes?.at(-1),
          last = item?.entries?.at(-1);
        return (
          <>
            <h3>Activity</h3>
            {d.history.map((h, i) => (
              <p key={i}>
                {readable(h.stage)} · {date(h.at)} {h.note}{" "}
                <External url={h.url} />
              </p>
            ))}
            {d.receipt && (
              <p>
                Simulated receipt · {d.receipt.reference} · ₹{d.receipt.rupees}{" "}
                · {date(d.receipt.at)}
              </p>
            )}
            {d.reviews?.map((r, i) => (
              <p key={i}>
                {r.rating}/5 · {r.comment}
              </p>
            ))}
            {d.payment === "demo_paid" ? (
              !d.reviews?.some((r) => r.author === user._id) && (
                <Action fields="rating comment" path={path + "reviews"}>
                  Leave review
                </Action>
              )
            ) : d.stage === "disputed" ? (
              <>
                {item.entries.map((e) => (
                  <p key={e._id}>
                    {e.author === user._id ? "You" : "Other party"} · {e.note} ·{" "}
                    {readable(e.proposal)} <External url={e.url} />
                  </p>
                ))}
                {item.escalatedAt ? (
                  <p>Under admin review</p>
                ) : (
                  <>
                    {last.author !== user._id && (
                      <Action
                        path={path + "disputes/accept"}
                        confirm={"Agree to " + last.proposal + "?"}
                        body={{ entryId: last._id }}
                      >
                        Accept proposal
                      </Action>
                    )}
                    <Action
                      fields="note proposal"
                      path={path + "disputes/respond"}
                    >
                      Respond
                    </Action>
                    <Action fields="reason" path={path + "disputes/escalate"}>
                      Request admin review
                    </Action>
                  </>
                )}
              </>
            ) : (
              <Fold title="Raise a dispute">
                <Action
                  path={path + "disputes"}
                  fields="note proposal"
                  confirm="Pause this gig for dispute resolution?"
                >
                  Open dispute
                </Action>
              </Fold>
            )}
            {g.teamId && <Team id={g.teamId} />}
          </>
        );
      }}
    </Data>
  );
}
