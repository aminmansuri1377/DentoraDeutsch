"use client";

import Image from "next/image";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { replay, rovingKeyTarget, useCompactLayout } from "../hooks";

const PLANS = [
  {
    id: "free",
    title: "Kostenlos",
    sub: "Für deinen täglichen Lernimpuls.",
    features: [
      "4 Lektionen pro Tag",
      "5 Herzen",
      "Ziele, Serie & Rangliste",
      "Community & Profil",
    ],
    cta: { label: "Kostenlos starten", primary: true },
  },
  {
    id: "premium",
    title: "Zahn Uni Pro",
    sub: "Für alle, die schneller vorankommen wollen.",
    features: [
      "Unbegrenzt Lektionen",
      "20 Herzen statt 5",
      "Spezialisierte Kurse mit Zertifikat",
      "Studierendenrabatt nach Verifizierung",
    ],
    cta: { label: "Pro entdecken", primary: false },
  },
] as const;

const CHECK_ICON = (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="3"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M20 6 9 17l-5-5" />
  </svg>
);

/** "Kostenlos / Pro" comparison. On compact screens the switch shows one plan at a time. */
export function PlansSection() {
  const compact = useCompactLayout();
  const [current, setCurrent] = useState(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const planRefs = useRef<Array<HTMLDivElement | null>>([]);
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (compact) replay(planRefs.current[current]);
  }, [current, compact]);

  function select(index: number, focus = false) {
    setCurrent(index);
    if (focus) tabRefs.current[index]?.focus({ preventScroll: true });
  }

  function onTabKeyDown(event: KeyboardEvent, index: number) {
    const target = rovingKeyTarget(event, index, PLANS.length);
    if (target === null) return;
    event.preventDefault();
    select(target, true);
  }

  return (
    <section className="block" id="pro" style={{ paddingTop: 20 }}>
      <div className="wrap">
        <div className="sh center">
          <span className="eyebrow">
            <i />
            DEIN ZUGANG
          </span>
          <h2>Kostenlos starten. Mit Pro weiterlernen.</h2>
          <p>
            Der Lernpfad ist für alle offen. Mit Pro lernst du ohne tägliches
            Lektionslimit und kannst spezialisierte Kurse abschließen.
          </p>
        </div>
        <div className="plan-switch" role="tablist" aria-label="Zugang vergleichen">
          {PLANS.map((plan, index) => (
            <button
              key={plan.id}
              ref={(element) => {
                tabRefs.current[index] = element;
              }}
              id={`plan-switch-tab-${index}`}
              role="tab"
              aria-controls={plan.id}
              aria-selected={current === index}
              tabIndex={current === index ? 0 : -1}
              onClick={() => select(index)}
              onKeyDown={(event) => onTabKeyDown(event, index)}
            >
              {plan.title}
            </button>
          ))}
        </div>
        <div className="plans">
          {PLANS.map((plan, index) => (
            <div
              key={plan.id}
              ref={(element) => {
                planRefs.current[index] = element;
              }}
              id={plan.id}
              className={`plan${plan.id === "premium" ? " pro" : ""} rv`}
              hidden={compact && current !== index}
              role={compact ? "tabpanel" : undefined}
              aria-labelledby={compact ? `plan-switch-tab-${index}` : undefined}
              style={
                { "--delay": `${(7 + index) % 3 * 65}ms` } as CSSProperties
              }
            >
              {plan.id === "premium" && (
                <>
                  <Image
                    className="plan-mascot"
                    src="/landing/img/pro.webp"
                    width={540}
                    height={304}
                    sizes="(max-width: 960px) 90vw, 420px"
                    alt=""
                    loading="lazy"
                  />
                  <span className="badge">PRO</span>
                </>
              )}
              <h3>{plan.title}</h3>
              <p className="sub">{plan.sub}</p>
              <ul>
                {plan.features.map((feature, position) => (
                  <li
                    key={feature}
                    style={
                      {
                        "--item-delay": `${130 + position * 65}ms`,
                      } as CSSProperties
                    }
                  >
                    {CHECK_ICON}
                    {feature}
                  </li>
                ))}
              </ul>
              <a
                href="/anmelden"
                className={plan.cta.primary ? "btn btn-primary" : "btn"}
              >
                {plan.cta.label}
              </a>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
