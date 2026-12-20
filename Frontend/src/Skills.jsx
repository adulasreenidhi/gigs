import { useState } from "react";
import { Link } from "react-router-dom";
import { Action, Data, Fold, External, readable, date } from "./Workbench";
import { MyPassport } from "./Passport";
import { label } from "./api";

export function Proof({ proof: p }) {
  return (
    <>
      <p>{p.title}</p>
      <p>{p.contribution || p.explanation}</p>
      <External url={p.url} />
      {p.original && (
        <>
          <p>Original · {p.original.explanation}</p>
          <External url={p.original.url} />
          <p>{p.change}</p>
          <p>Revision · {p.revision?.explanation}</p>
          <External url={p.revision?.url} />
        </>
      )}
    </>
  );
}
function Evaluate({ id, kind }) {
  return (
    <Action path="/evaluations" body={{ id, kind }}>
      Start assessment
    </Action>
  );
}
function Attempt({ a }) {
  const path = "/challenges/" + a._id;
  const revised = a.revision?.at;
  return (
    <section>
      <h3>{label(a.skill)}</h3>
      <p>{a.task}</p>
      {a.original?.at && <p>Change request · {a.change}</p>}
      {revised ? (
        <>
          <Evaluate id={a._id} kind="challenge" />
          <Action
            method="PUT"
            path={path + "/sharing"}
            body={{ shared: !a.shared }}
          >
            {a.shared ? "Make private" : "Share practice"}
          </Action>
        </>
      ) : (
        <Action
          path={path + (a.original?.at ? "/revision" : "/original")}
          fields="url tools explanation"
        >
          {a.original?.at ? "Submit revision" : "Submit original"}
        </Action>
      )}
    </section>
  );
}
function Review({ e }) {
  const path = "/evaluations/" + e._id;
  return (
    <section>
      <h3>
        {label(e.skill)} · {readable(e.status)}
      </h3>
      <Proof proof={e.proof} />
      {e.status === "defence" && (
        <Action
          path={path + "/defend"}
          fields="answer1 answer2 useAI"
          values={{
            labels: {
              answer1: e.questions[0] + " (20+ characters)",
              answer2: e.questions[1] + " (20+ characters)",
            },
          }}
          transform={({ answer1, answer2, useAI }) => ({
            answers: [answer1, answer2],
            useAI,
          })}
        >
          Submit answers
        </Action>
      )}
      {e.status === "pending" && <p>Waiting for a reviewer.</p>}
      {e.feedback && <p>{e.feedback}</p>}
      {e.status === "graded" && (
        <>
          <Action
            path={path + "/sharing"}
            method="PUT"
            body={{ shared: !e.shared }}
          >
            {e.shared ? "Hide from recruiters" : "Share with recruiters"}
          </Action>
          <Fold title="Request a second review">
            <Action path={path + "/appeal"} fields="reason">
              Appeal grade
            </Action>
          </Fold>
        </>
      )}
    </section>
  );
}
export default function Skills() {
  return (
    <>
      <p>
        Submit your work, answer two questions about your decisions and choose
        what recruiters see. Practice is unpaid.
      </p>
      <Data path="/me/passport">
        {(p) => (
          <>
            <div className="skill-summary">
              <MyPassport card={p.card} />
              <div>
                <h3>
                  {p.card.level} · {p.card.rating ?? "Unrated"}
                </h3>
                {p.card.skills.map((s) => (
                  <p key={s.skill}>
                    {label(s.skill)} · {s.rating ? s.rating + "/5" : "Unrated"}
                  </p>
                ))}
                <Link to="/setup">Edit skills</Link>
              </div>
            </div>
            <h2>Practice</h2>
            {p.practice.map((a) => (
              <Attempt key={a._id} a={a} />
            ))}
            <Fold title="Choose a practical challenge">
              <Data path="/challenges">
                {(rows) =>
                  rows
                    .filter((r) => !p.practice.some((a) => a.skill === r.skill))
                    .map((r) => (
                      <section key={r.skill}>
                        <h3>
                          {label(r.skill)} {r.recommended && "· Suggested"}
                        </h3>
                        <p>{r.task}</p>
                        <Action path="/challenges" body={{ skill: r.skill }}>
                          Start challenge
                        </Action>
                      </section>
                    ))
                }
              </Data>
            </Fold>
          </>
        )}
      </Data>
      <Fold title="This week’s challenge">
        <Data path="/weekly">
          {(w) => (
            <>
              <h3>{label(w.skill)}</h3>
              <p>{w.task}</p>
              {w.submission ? (
                <Evaluate kind="weekly" id={w.submission._id} />
              ) : (
                <Action
                  path="/weekly"
                  body={{ skill: w.skill, week: w.week }}
                  fields="url explanation"
                >
                  Submit weekly work
                </Action>
              )}
            </>
          )}
        </Data>
      </Fold>
      <Fold title="Previous weeks">
        <Data path="/weekly/history" paged={12}>
          {(rows) =>
            rows.map((w) => (
              <section key={w._id}>
                <p>
                  {w.week} · {w.task}
                </p>
                <Evaluate kind="weekly" id={w._id} />
              </section>
            ))
          }
        </Data>
      </Fold>
      <h2>Assessments</h2>
      <Fold title="Add portfolio or GitHub work">
        <p>
          Use a public project you worked on. For GitHub, list up to three file
          paths for review. AI is optional.
        </p>
        <Action
          path="/evaluations"
          fields="title skill url contribution paths useAI"
          body={{ kind: "portfolio" }}
        >
          Submit proof
        </Action>
      </Fold>
      <Data
        path="/me/evaluations"
        paged={12}
        empty="Your assessments will appear here."
      >
        {(rows) => rows.map((e) => <Review key={e._id} e={e} />)}
      </Data>
      <Fold title="Rating history">
        <Data path="/me/rating-history" paged={20}>
          {(rows) =>
            rows.map((r, i) => (
              <p key={i}>
                {date(r.at)} · {r.before ?? "Unrated"} → {r.after ?? "Unrated"}
              </p>
            ))
          }
        </Data>
      </Fold>
      <Fold title="Earning milestones">
        <Data path="/me/roadmap">
          {(d) =>
            d.milestones.map((m) => (
              <p key={m.rupees}>
                ₹{m.rupees} ·{" "}
                {m.reached
                  ? "Reached"
                  : "₹" + (m.rupees - d.paid) + " remaining"}
              </p>
            ))
          }
        </Data>
      </Fold>
    </>
  );
}
