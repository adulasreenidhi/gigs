import "./hub.css";
import { Action, Fold, Sync, DeliveryTools } from "./Workbench";
import "./studio.css";
import { useRef, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { X } from "lucide-react";
import { api, label, useData, useAction } from "./api";
import { Pending } from "./Fields";
import { money, status } from "./gigFormat";

function Offer({ g, submit, busy }) {
  const instant = g.mode === "instant",
    trust = useData("/gigs/" + g._id + "/trust"),
    t = trust.data;
  const verification = useData("/verification"),
    [note, set] = useState("");
  const { exact, missing, fits, extraMinutes } = g.match;
  return (
    <>
      <h3>How you match</h3>
      <p>
        {exact.length
          ? "Matched skills: " + exact.map(label).join(", ") + ". "
          : "No exact skill matches yet. "}
        {fits
          ? "Fits your daily availability."
          : extraMinutes + " min beyond your daily availability."}
      </p>
      {missing.length > 0 && (
        <p>Skills to practice: {missing.map(label).join(", ")}.</p>
      )}
      <h3>About {g.company}</h3>
      {t ? (
        <p>
          {t.verified
            ? "Verified recruiter"
            : t.demoVerified
              ? "Demo review complete"
              : "Unverified recruiter"}{" "}
          · {t.completed} completed · {t.paid} simulated{" "}
          {t.paid === 1 ? "payout" : "payouts"} · {t.openDisputes} open{" "}
          {t.openDisputes === 1 ? "dispute" : "disputes"}
        </p>
      ) : (
        <Pending request={trust} />
      )}
      {!verification.data ? (
        <Pending request={verification} />
      ) : verification.data.provider === "twilio" &&
        !verification.data.verified ? (
        <Link to="/verify" className="btn">
          Complete verification
        </Link>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(
              instant ? "claim" : "apply",
              !instant && note.trim() ? { note: note.trim() } : {},
            );
          }}
        >
          {instant ? (
            <p>Claim now. Your deadline starts once you accept the terms.</p>
          ) : (
            <label>
              Note to the recruiter (optional)
              <textarea
                rows={3}
                maxLength={600}
                placeholder="Describe a similar project or how you’d approach this brief."
                value={note}
                onChange={(e) => set(e.target.value)}
              />
            </label>
          )}
          <button className="btn" disabled={busy}>
            {instant ? "Claim this gig" : "Send application"}
          </button>
        </form>
      )}
    </>
  );
}
function Delivery({ g, submit, busy }) {
  const [done, set] = useState(g.checked || []);
  const revision = g.history?.filter((h) => h.stage === "revision").at(-1);
  return (
    <>
      {revision && <p>Requested changes: {revision.note}</p>}
      {g.requiresAcceptance ? (
        <>
          <p>
            Accepting starts your {g.deliveryHours}-hour deadline. The agreed
            amount is {money(g.rupees)} with up to {g.revisionLimit} revisions.
          </p>
          <button
            disabled={busy}
            className="btn"
            onClick={() => submit("agreement/accept", { accept: true })}
          >
            Accept terms and start
          </button>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(
              "submit",
              Object.fromEntries(new FormData(e.currentTarget)),
              done,
            );
          }}
        >
          <p>Due {new Date(g.dueAt).toLocaleString("en-IN")}</p>
          {g.criteria.map((c, i) => (
            <label className="done" key={i}>
              <input
                required
                type="checkbox"
                checked={done.includes(i)}
                onChange={(e) =>
                  set(
                    e.target.checked
                      ? [...done, i]
                      : done.filter((n) => n !== i),
                  )
                }
              />
              {c}
            </label>
          ))}
          <label>
            Shareable HTTPS link
            <input
              required
              type="url"
              pattern="https://.+"
              name="url"
              placeholder="https://…"
            />
          </label>
          <label>
            What did you deliver?
            <textarea name="note" maxLength={800} required />
          </label>
          <button className="btn" disabled={busy}>
            Submit work
          </button>
        </form>
      )}
    </>
  );
}
export default function GigDialog({ id, close, update, user }) {
  const ref = useRef(null),
    path = "/gigs/" + id,
    request = useData(path),
    g = request.data,
    action = useAction();
  const [message, announce] = useState("");
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  function submit(endpoint, body, done) {
    action.run(async () => {
      if (done) await api(path + "/checklist", { checked: done }, "PUT");
      await api(path + "/" + endpoint, body);
      announce(
        {
          apply: "Application sent",
          claim: "Gig claimed",
          "agreement/accept": "Terms accepted",
          submit: "Work submitted",
        }[endpoint],
      );
      request.retry();
      update();
      ref.current.scrollTop = 0;
    });
  }
  const active = ["assigned", "revision"].includes(g?.status);
  return (
    <dialog
      ref={ref}
      aria-label="Gig details"
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <article className="panel">
        <button className="close" aria-label="Close" onClick={close}>
          <X />
        </button>
        {message && <strong role="status">{message}</strong>}
        {!g ? (
          <Pending request={request} />
        ) : (
          <>
            <p>{g.company}</p>
            <h2>{g.title}</h2>
            <div className="terms">
              <b>{money(g.rupees)}</b> · {g.minutes} min · {g.deliveryHours}h
              delivery · {g.revisionLimit} revisions
            </div>
            <p>
              Demo payment ·{" "}
              {g.beginner ? "Beginner friendly" : "Experience helpful"} ·{" "}
              {g.device === "computer"
                ? "Computer required"
                : "Phone or computer"}
            </p>
            {g.status !== "open" && <h3>{status(g)}</h3>}
            <p>{g.brief}</p>
            {(!active || g.requiresAcceptance) && (
              <>
                <h3>What to deliver</h3>
                <ul>
                  {g.criteria?.map((c, i) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
              </>
            )}
            {g.status === "open" && (
              <Offer g={g} submit={submit} busy={action.busy} />
            )}
            {active && <Delivery g={g} submit={submit} busy={action.busy} />}
            {g.status === "applied" && (
              <p>
                The recruiter will review your application. Check My work for
                their decision.
              </p>
            )}
            {g.status === "submitted" && (
              <p>
                Waiting for the recruiter to approve your work or request
                changes.
              </p>
            )}
            {g.status === "approved" && (
              <p>
                {g.payment === "demo_paid"
                  ? "This simulated payment counts toward your ₹500 goal."
                  : "Your work was approved. Payment is still pending."}
              </p>
            )}
            {action.error && (
              <p role="alert">
                {action.error}{" "}
                <button
                  disabled={action.busy}
                  onClick={() => {
                    action.fail("");
                    request.retry();
                  }}
                >
                  Refresh details
                </button>
              </p>
            )}
            {g.status !== "open" && (
              <Link className="back-work" onClick={close} to="/work">
                View my work
              </Link>
            )}
          </>
        )}

        {g && (
          <Sync.Provider
            value={(msg) => {
              announce(msg);
              request.retry();
              update();
            }}
          >
            {g.status === "open" && (
              <>
                <Action method="PUT" path={"/saved/" + id}>
                  Save gig
                </Action>
                <Coach path={path} />
                <Fold title="Report gig">
                  <Action path={path + "/report"} fields="reason">
                    Send report
                  </Action>
                </Fold>
              </>
            )}
            {g.status === "pitched" && (
              <Action
                path={"/pitches/" + id + "/withdraw"}
                confirm="Withdraw your pitch?"
              >
                Withdraw pitch
              </Action>
            )}
            {[
              "assigned",
              "revision",
              "submitted",
              "approved",
              "disputed",
            ].includes(g.status) && (
              <Fold title="Activity, team and payment">
                <DeliveryTools g={g} user={user} />
              </Fold>
            )}
          </Sync.Provider>
        )}
      </article>
    </dialog>
  );
}

function Coach({ path }) {
  const [result, set] = useState(null);
  return result ? (
    <section>
      <p>{result.advice}</p>
      <ol>
        {result.checklist.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ol>
    </section>
  ) : (
    <Action path={path + "/coach"} onDone={set}>
      Get guidance
    </Action>
  );
}
