import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { api, useData, useAction, label } from "./api";
import { Pending, Submit } from "./Fields";

function Mobile({ demo, refresh }) {
  const [phone, setPhone] = useState(""),
    [challenge, set] = useState(null),
    [remaining, count] = useState(0),
    action = useAction();
  useEffect(() => {
    if (!remaining) return;
    const timer = setTimeout(() => count(remaining - 1), 1000);
    return () => clearTimeout(timer);
  }, [remaining]);
  function send() {
    action.run(async () => {
      set(await api("/verification/mobile/start", { phone, consent: true }));
      count(60);
    });
  }
  function confirm(e) {
    e.preventDefault();
    const code = e.currentTarget.elements.code.value;
    action.run(async () => {
      await api("/verification/mobile/confirm", { phone, code });
      refresh();
    });
  }
  return challenge ? (
    <form onSubmit={confirm}>
      <p>
        {challenge.demoCode
          ? "Demo code " + challenge.demoCode
          : "We sent a code to +91 ••••••" + phone.slice(-4)}
      </p>
      <label>
        Six-digit code
        <input
          name="code"
          autoComplete="one-time-code"
          inputMode="numeric"
          pattern="[0-9]{6}"
          maxLength={6}
          required
        />
      </label>
      <Submit action={action}>Confirm code</Submit>
      <button
        type="button"
        className="inklink"
        disabled={!!remaining || action.busy}
        onClick={send}
      >
        Resend{remaining ? " in " + remaining + "s" : ""}
      </button>
      <button
        type="button"
        className="inklink"
        disabled={action.busy}
        onClick={() => {
          set(null);
          action.fail("");
        }}
      >
        Change number
      </button>
    </form>
  ) : (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <label>
        Indian mobile number (+91)
        <input
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="10 digits"
          pattern="[6-9][0-9]{9}"
          required
          maxLength={10}
        />
      </label>
      <label className="tick">
        <input type="checkbox" required />
        {demo
          ? "Use this test number for the demo."
          : "I agree to receive a verification SMS."}
      </label>
      <Submit action={action}>{demo ? "Get demo code" : "Send code"}</Submit>
    </form>
  );
}
function CardUpload({ refresh }) {
  const [file, choose] = useState(null),
    [preview, show] = useState(""),
    action = useAction();
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    show(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  function submit(e) {
    e.preventDefault();
    action.run(async () => {
      await api("/verification/student-card", file);
      refresh();
    });
  }
  return (
    <form onSubmit={submit}>
      <p>
        Keep your name, college and validity visible. Cover unrelated details
        and barcodes. JPEG or PNG up to 4 MB.
      </p>
      <label>
        Student ID card
        <input
          type="file"
          accept="image/jpeg,image/png"
          required
          onChange={(e) => {
            const f = e.target.files[0];
            action.fail("");
            if (
              f &&
              (!["image/png", "image/jpeg"].includes(f.type) ||
                f.size > 4194304)
            ) {
              action.fail("Choose a JPEG or PNG up to 4 MB.");
              e.target.value = "";
              choose(null);
            } else choose(f);
          }}
        />
      </label>
      {file && preview && (
        <img className="idpreview" src={preview} alt="Selected ID preview" />
      )}
      <label className="tick" key={preview}>
        <input type="checkbox" required />I agree to temporary storage for admin
        review for up to 48 hours.
      </label>
      <Submit action={action}>Submit ID for review</Submit>
    </form>
  );
}
export default function Verify({ user }) {
  const request = useData("/verification"),
    v = request.data,
    action = useAction(),
    student = user.role === "student";
  if (!v) return <Pending request={request} />;
  const demo = v.provider === "demo",
    ready = v.mobileVerified || (demo && v.mode === "demo");
  return (
    <>
      <span className="kicker">{user.role} · 02 / 02</span>
      <h1>
        Verify your <em>account.</em>
      </h1>
      {demo && (
        <p className="notice">
          Demo only. Use fictional details and a sample ID. No SMS will be sent.
        </p>
      )}
      {!ready ? (
        v.provider ? (
          <Mobile demo={demo} refresh={request.retry} />
        ) : (
          <p>Mobile verification is unavailable. Please try again later.</p>
        )
      ) : (
        <>
          <p>
            {v.mobileVerified ? "Mobile verified" : "Demo mobile confirmed"} ·
            •••• {v.phoneEnding}
          </p>
          <h3>
            {student ? "Student ID" : "Business"} ·{" "}
            {label(v.status.replaceAll("_", " "))}
          </h3>
          {v.reason && <p>{v.reason}</p>}
          {v.status === "pending" && (
            <p>
              Your details are awaiting review. Check back here for updates.
            </p>
          )}
          {!student ? (
            <Link className="inklink" to="/setup">
              {user.business?.category
                ? "Edit business details"
                : "Submit business details"}
            </Link>
          ) : v.status === "pending" ? (
            <button
              className="inklink"
              disabled={action.busy}
              onClick={() =>
                action.run(async () => {
                  await api("/verification/student-card", undefined, "DELETE");
                  request.retry();
                })
              }
            >
              Withdraw submission
            </button>
          ) : !v.reviewed ? (
            <CardUpload refresh={request.retry} />
          ) : (
            <p>
              Valid until {new Date(v.validUntil).toLocaleDateString("en-IN")}
            </p>
          )}
          {action.error && <p role="alert">{action.error}</p>}
          <button className="inklink" onClick={request.retry}>
            Refresh status
          </button>
        </>
      )}
    </>
  );
}
