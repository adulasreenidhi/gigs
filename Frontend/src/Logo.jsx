import { Link } from "react-router-dom";
export function Logo() {
  return (
    <Link className="logo" to="/" aria-label="st. Gigs home">
      st<span>.</span> <b>Gigs</b>
    </Link>
  );
}
