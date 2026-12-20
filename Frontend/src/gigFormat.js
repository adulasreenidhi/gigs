import { label } from "./api";
export const money = (n) => "₹" + n.toLocaleString("en-IN");
export const status = (g) =>
  g.payment === "demo_paid"
    ? "Paid · demo"
    : g.requiresAcceptance
      ? "Review terms"
      : {
          applied: "Applied",
          assigned: "In progress",
          revision: "Changes requested",
          submitted: "In review",
          approved: "Payment pending",
          not_selected: "Not selected",
          disputed: "On hold",
        }[g.status] || label(g.status?.replaceAll("_", " "));
