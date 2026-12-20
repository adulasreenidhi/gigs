import { useState } from "react";
import {
  Action,
  Data,
  Fold,
  External,
  scope,
  readable,
  date,
} from "./Workbench";
import { label } from "./api";
import { money } from "./gigFormat";
import { Link } from "react-router-dom";

function Need({ n, student }) {
  const [draft, set] = useState();
  return (
    <section>
      <h3>
        {n.company} · {label(n.skill)}
      </h3>
      <p>
        {n.area} {n.distanceMeters != null && " · " + n.distanceMeters + " m"}
      </p>
      <p>{n.observation}</p>
      {student ? (
        n.pitch ? (
          <p>Pitch · {readable(n.pitch.stage)}</p>
        ) : (
          <Fold title="Pitch this business">
            <p>{n.suggestedOffer}</p>
            {!draft ? (
              <Action
                path="/radar/draft"
                fields="deliverable rupees minutes"
                body={{ company: n.company }}
                onDone={(r, terms) => set({ ...r, terms })}
              >
                Draft message
              </Action>
            ) : (
              <Action
                path={"/radar/" + n._id + "/pitch"}
                fields="message criteria deliveryHours revisionLimit"
                body={draft.terms}
                values={draft}
                confirm="Send this proposal to the recruiter?"
              >
                Send pitch
              </Action>
            )}
          </Fold>
        )
      ) : (
        <Action
          method="PUT"
          path="/radar/needs"
          body={{
            skill: n.skill,
            area: n.area,
            observation: n.observation,
            active: !n.active,
          }}
        >
          {n.active ? "Pause request" : "Reopen request"}
        </Action>
      )}
    </section>
  );
}
export function Radar({ student }) {
  const [near, set] = useState(null),
    [area, filter] = useState("");
  return (
    <>
      <p>
        {student
          ? "Find requests that match your skills. Agree on scope and price before you begin."
          : "Let students propose paid work for a specific business need."}
      </p>
      {student ? (
        <Fold title="Search nearby">
          <p>
            Enter approximate coordinates. Google search shares them with Google
            if enabled.
          </p>
          <Action
            path="/radar/nearby"
            fields="lat lng category includeGoogle"
            onDone={set}
          >
            Search within 2.5 km
          </Action>
          {near && (
            <>
              <h3>Nearby requests</h3>
              {!near.opportunities.length && (
                <p>No matching requests nearby.</p>
              )}
              {near.opportunities.map((n) => (
                <Need key={n._id} n={n} student />
              ))}
              {near.external.status !== "off" && (
                <>
                  <h3>Google Maps · {readable(near.external.status)}</h3>
                  <p>
                    Public listings only. Missing website details do not confirm
                    a business needs a site.
                  </p>
                  {near.external.places.map((p, i) => (
                    <section key={i}>
                      <External url={p.mapsUrl}>{p.name}</External>
                      <p>
                        {p.websiteListed
                          ? "Website listed"
                          : "No website listed"}
                      </p>
                      {p.attributions.map((a, j) => (
                        <External key={j} url={a.providerUri}>
                          {a.provider}
                        </External>
                      ))}
                    </section>
                  ))}
                </>
              )}
            </>
          )}
        </Fold>
      ) : (
        <>
          <Fold title="Post a local request">
            <Action
              path="/radar/needs"
              method="PUT"
              fields="area skill observation"
              body={{ active: true }}
            >
              Publish request
            </Action>
          </Fold>
          <Fold title="Post with a public business location">
            <Action
              path="/radar/needs"
              method="PUT"
              fields="area skill observation lat lng"
              transform={({ lat, lng, ...v }) => ({
                ...v,
                location: { lat, lng },
                active: true,
              })}
            >
              Publish with location
            </Action>
          </Fold>
        </>
      )}
      <form
        className="bar"
        onSubmit={(e) => {
          e.preventDefault();
          filter(e.currentTarget.elements.areaFilter.value.trim());
        }}
      >
        <input name="areaFilter" placeholder="Area, e.g. campus" aria-label="Area" />
        <button className="line-act">Filter</button>
      </form>
      <Data
        key={area}
        path={"/radar?area=" + encodeURIComponent(area)}
        paged={12}
        empty="No matching requests. Try another area or update your skills."
      >
        {(rows) =>
          rows.map((n) => <Need key={n._id} n={n} student={student} />)
        }
      </Data>
    </>
  );
}
export function Services({ student }) {
  return (
    <>
      {student && (
        <Fold title="Offer a service">
          <Action path="/services" fields={scope}>
            Publish service
          </Action>
        </Fold>
      )}
      <Data path={student ? "/me/services" : "/services"} paged={12}>
        {(rows) =>
          rows.map((s) => (
            <section key={s._id}>
              <h3>
                {s.title} · {money(s.rupees)}
              </h3>
              <p>
                {s.name} {s.skills.map(label).join(", ")} · {s.minutes} min ·{" "}
                {s.deliveryHours}h delivery · {s.revisionLimit} revisions
              </p>
              <p>{s.brief}</p>
              <p>{s.criteria.join(" · ")}</p>
              {student ? (
                <>
                  <Action
                    path={"/services/" + s._id}
                    method="PUT"
                    body={{ ...s, active: !s.active }}
                  >
                    {s.active ? "Pause listing" : "Reactivate"}
                  </Action>
                  <Fold title="Edit service">
                    <Action
                      path={"/services/" + s._id}
                      method="PUT"
                      fields={scope}
                      values={s}
                      body={{ active: s.active }}
                    >
                      Update service
                    </Action>
                  </Fold>
                </>
              ) : (
                <>
                  <Action path={"/talent/" + s.seller} method="PUT">
                    Save student
                  </Action>
                  <Fold title="Request booking">
                    <Action path={"/services/" + s._id + "/book"} fields="note">
                      Send booking request
                    </Action>
                  </Fold>
                </>
              )}
            </section>
          ))
        }
      </Data>
    </>
  );
}
export function Inbox({ student }) {
  return (
    <>
      <h2>Invitations</h2>
      <Data path="/invitations" paged={12}>
        {(rows) =>
          rows.map((g) => (
            <section key={g._id}>
              <h3>
                {g.title} · {money(g.rupees)}
              </h3>
              <p>
                {g.company} · {g.minutes} min · {g.deliveryHours}h delivery
              </p>
              <p>{g.brief}</p>
              <p>{g.criteria.join(" · ")}</p>
              {(student ? ["accept", "decline"] : ["withdraw"]).map((a) => (
                <Action
                  key={a}
                  confirm={label(a) + " invitation?"}
                  path={"/invitations/" + g._id + "/" + a}
                >
                  {label(a)}
                </Action>
              ))}
            </section>
          ))
        }
      </Data>
      <h2>Notifications</h2>
      <Data path="/notifications" paged={20}>
        {(d) => (
          <>
            <p>{d.unread} unread</p>
            {d.items.map((n) => (
              <section key={n._id}>
                <h3>{n.title}</h3>
                <p>
                  {readable(n.kind)} · {date(n.at)}
                </p>
                <Link to={student ? "/work" : "/studio/hiring"}>View work</Link>{" "}
                {!n.readAt && (
                  <Action
                    path={"/notifications/" + n._id + "/read"}
                    method="PUT"
                  >
                    Mark read
                  </Action>
                )}
              </section>
            ))}
          </>
        )}
      </Data>
    </>
  );
}
