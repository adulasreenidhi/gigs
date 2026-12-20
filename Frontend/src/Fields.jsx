import { ArrowRight } from "lucide-react";
export function Submit({ action, children }) {
  return (
    <>
      {action.error && (
        <p className="issue" role="alert">
          {action.error}
        </p>
      )}
      <button className="btn" disabled={action.busy}>
        {action.busy ? "Please wait…" : children}
        <ArrowRight size={18} />
      </button>
    </>
  );
}
export function Pending({ request }) {
  return request.error ? (
    <p role="alert">
      {request.error}{" "}
      <button className="inklink" onClick={request.retry}>
        Retry
      </button>
    </p>
  ) : (
    <p role="status">Loading…</p>
  );
}
