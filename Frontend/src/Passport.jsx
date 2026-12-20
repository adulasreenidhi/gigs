import { useState, useRef } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Star,
  Wifi,
  RotateCw,
  BadgeCheck,
} from "lucide-react";
import { label } from "./api";
import "./passport.css";

const samples = [
  {
    name: "Ananya Rao",
    title: "Visual designer",
    rating: 4.8,
    skills: ["Figma", "Canva", "Illustration"],
    work: ["Designed a café menu", "Created a campus fest identity"],
    color: "red",
    number: "0824",
  },
  {
    name: "Kabir Shah",
    title: "Web developer",
    rating: 4.6,
    skills: ["React", "CSS", "JavaScript"],
    work: ["Built an event sign-up page", "Created a searchable menu"],
    color: "paper",
    number: "0416",
  },
  {
    name: "Meera Roy",
    title: "Content writer",
    rating: 4.9,
    skills: ["Copywriting", "Editing"],
    work: [
      "Wrote three product launch captions",
      "Edited a college newsletter",
    ],
    color: "night",
    number: "0352",
  },
];
const ornament = (
  <svg className="engraving" viewBox="0 0 440 274" aria-hidden="true">
    {Array.from({ length: 58 }, (_, i) => (
      <ellipse
        key={i}
        cx="377"
        cy="135"
        rx="78"
        ry="178"
        transform={"rotate(" + i * 3.1 + " 377 135)"}
        fill="none"
        stroke="currentColor"
        strokeWidth=".68"
      />
    ))}
  </svg>
);
function Chip() {
  return (
    <span className="chip">
      <svg
        viewBox="0 0 50 38"
        fill="none"
        stroke="currentColor"
        strokeWidth=".9"
      >
        <path d="M0 12h14l5-6V0M0 25h14l5 7v6m12 0v-6l5-7h14m0-13H36l-5-6V0M14 12v13m22-13v13M19 6h12M19 32h12" />
        <rect x="19" y="11" width="12" height="16" rx="3" />
      </svg>
    </span>
  );
}
export function Passport({ person = samples[0], onChange, side = false }) {
  const [flip, setFlip] = useState(false);
  const drag = useRef(null),
    swiped = useRef(false);
  const tilt = (e) => {
    if (
      side ||
      e.pointerType !== "mouse" ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const el = e.currentTarget,
      b = el.getBoundingClientRect();
    el.style.setProperty(
      "--tiltX",
      ((e.clientX - b.left) / b.width - 0.5) * 13 + "deg",
    );
    el.style.setProperty(
      "--tiltY",
      ((e.clientY - b.top) / b.height - 0.5) * -13 + "deg",
    );
  };
  const faces = (
    <span className={"surfaces " + (flip ? "turned" : "")}>
      <span className={"face " + person.color} aria-hidden={flip}>
        {ornament}
        <span className="passtop">
          <span className="cardlogo">
            st. <b>Gigs</b>
          </span>
          <span className="passtype">SKILL PASSPORT</span>
        </span>
        <span className="chiprow">
          <Chip />
          <Wifi className="contactless" />
        </span>
        <span className="cardnumber">
          ST &nbsp;•&nbsp; {person.number} &nbsp;•&nbsp;{" "}
          {person.demo ? "DEMO" : "ACE"}
        </span>
        <span className="passbottom">
          <span className="holder">
            <strong>{person.name}</strong>
            <span>{person.title}</span>
          </span>
          <span className="passrating">
            {person.rating ? (
              <>
                <Star fill="currentColor" />
                {person.rating.toFixed(1)}
                <small>/5</small>
              </>
            ) : (
              "Unrated"
            )}
          </span>
        </span>
      </span>
      <span className={"face reverse " + person.color} aria-hidden={!flip}>
        <span className="stripe"></span>
        <span className="skillback">
          {person.skills.length
            ? person.skills.join("  /  ")
            : "Add your first skill"}
        </span>
        <span className="workback">
          {person.work.length
            ? person.work.slice(0, 2).map((w, i) => <span key={i}>{w}</span>)
            : "Assessed work will appear here."}
        </span>
        <span className="backfoot">
          {person.number.length === 4 && person.demo
            ? "Sample passport"
            : person.verification?.verified
              ? "Student ID reviewed"
              : person.verification?.demoVerified
                ? "Demo ID reviewed"
                : "Skill Passport"}
          <RotateCw />
        </span>
      </span>
    </span>
  );
  if (side)
    return (
      <button
        type="button"
        className="plastic"
        tabIndex={-1}
        aria-label={"Show " + person.name}
        onClick={onChange}
      >
        {faces}
      </button>
    );
  return (
    <button
      type="button"
      className="plastic"
      aria-label={"Flip " + person.name + "’s Skill Passport"}
      aria-pressed={flip}
      onPointerMove={tilt}
      onPointerLeave={(e) => {
        e.currentTarget.style.setProperty("--tiltX", "0deg");
        e.currentTarget.style.setProperty("--tiltY", "0deg");
      }}
      onPointerDown={(e) => {
        drag.current = e.clientX;
        swiped.current = false;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
      onPointerUp={(e) => {
        if (
          onChange &&
          drag.current !== null &&
          Math.abs(e.clientX - drag.current) > 45
        ) {
          swiped.current = true;
          onChange(e.clientX < drag.current ? 1 : -1);
        }
        drag.current = null;
      }}
      onClick={() => {
        if (!swiped.current) setFlip((v) => !v);
        swiped.current = false;
      }}
    >
      {faces}
    </button>
  );
}
export function MyPassport({ card }) {
  const verified = card.verification?.verified;
  return (
    <div className="personal">
      <Passport
        person={{
          ...card,
          color: "red",
          title: card.skills.length ? label(card.skills[0].skill) : "Student",
          skills: card.skills.map((s) => label(s.skill)),
          number: card.id.slice(-6).toUpperCase(),
          work: card.work.map((w) => w.title),
        }}
      />
      <span className="hint">
        {verified && <BadgeCheck size={17} />}{" "}
        {verified ? "Student ID reviewed · " : ""}Tap to flip your passport
      </span>
    </div>
  );
}
export function Deck() {
  const [index, set] = useState(0);
  const go = (d) => set((i) => (i + d + samples.length) % samples.length);
  return (
    <div
      className="deck"
      id="passport"
      role="region"
      aria-label="Example Skill Passports"
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          const deck = e.currentTarget;
          go(e.key === "ArrowLeft" ? -1 : 1);
          requestAnimationFrame(() =>
            deck
              .querySelector(".center .plastic")
              ?.focus({ preventScroll: true }),
          );
        }
      }}
    >
      <div className="stack">
        {samples.map((p, i) => {
          const position = (i - index + 3) % 3;
          return (
            <div
              className={"slot " + ["center", "right", "left"][position]}
              key={p.name}
            >
              <Passport
                key={position === 0 ? "front" : "side"}
                person={{ ...p, demo: true }}
                side={position !== 0}
                onChange={position ? () => set(i) : go}
              />
            </div>
          );
        })}
        <button
          className="switch prev"
          onClick={() => go(-1)}
          aria-label="Previous passport"
        >
          <ArrowLeft />
        </button>
        <button
          className="switch next"
          onClick={() => go(1)}
          aria-label="Next passport"
        >
          <ArrowRight />
        </button>
      </div>
      <div className="deckmeta" aria-live="polite">
        <span className="sr">
          {samples[index].name}, {samples[index].title}, rated{" "}
          {samples[index].rating} out of 5
        </span>
        {samples.map((p, i) => (
          <button
            key={p.name}
            className="dot"
            aria-label={"View " + p.name}
            aria-pressed={index === i}
            onClick={() => set(i)}
          >
            <span />
          </button>
        ))}
      </div>
      <p className="flip-note">Tap a card to flip</p>
    </div>
  );
}
