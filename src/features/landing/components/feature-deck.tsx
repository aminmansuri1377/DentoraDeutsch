"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useCompactLayout, useMediaQuery } from "../hooks";

const CARD_GAP = 14;

const DECK_TITLES = [
  "Kleine Ziele, große Wirkung.",
  "Die Rangliste.",
  "Lernen ist ein Teamsport.",
  "Ein Zertifikat für jeden Kurs.",
  "Abzeichen, Herzen & Edelsteine.",
] as const;

/** Stagger delay for rows inside the feature cards. */
function itemDelay(index: number): CSSProperties {
  return { "--item-delay": `${130 + index * 65}ms` } as CSSProperties;
}

function cardDelay(delay: number): CSSProperties {
  return { "--delay": `${delay}ms` } as CSSProperties;
}

const WEEK = [
  { day: "Mo", state: "on" },
  { day: "Di", state: "on" },
  { day: "Mi", state: "on" },
  { day: "Do", state: "on" },
  { day: "Fr", state: "today" },
  { day: "Sa", state: "off" },
  { day: "So", state: "off" },
] as const;

const LEAGUE = [
  { rank: 1, initials: "LK", name: "Lena K.", xp: "1.240 XP", me: false },
  { rank: 2, initials: "DU", name: "Du", xp: "1.185 XP", me: true },
  { rank: 3, initials: "JM", name: "Jonas M.", xp: "980 XP", me: false },
] as const;

const STROKE = {
  fill: "none",
  stroke: "currentColor",
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

/** Feature cards deck. Below 960px it becomes a snap carousel with arrows and dots. */
export function FeatureDeck() {
  const compact = useCompactLayout();
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const deckRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [liked, setLiked] = useState(false);

  useEffect(() => {
    const deck = deckRef.current;
    if (!deck || !compact) return;
    const onScroll = () => {
      const next = Math.max(
        0,
        Math.min(
          DECK_TITLES.length - 1,
          Math.round(deck.scrollLeft / (deck.clientWidth + CARD_GAP)),
        ),
      );
      setIndex(next);
    };
    onScroll();
    deck.addEventListener("scroll", onScroll, { passive: true });
    return () => deck.removeEventListener("scroll", onScroll);
  }, [compact]);

  function moveTo(target: number) {
    const deck = deckRef.current;
    if (!deck) return;
    deck.scrollTo({
      left: target * (deck.clientWidth + CARD_GAP),
      behavior: (reduced ? "instant" : "smooth") as ScrollBehavior,
    });
  }

  const atStart = compact && index === 0;
  const atEnd = compact && index === DECK_TITLES.length - 1;

  return (
    <>
      <div className="deck-controls" role="group" aria-label="Funktionskarten">
        <button
          aria-label="Vorherige Karte"
          disabled={atStart}
          onClick={() => moveTo(index - 1)}
        >
          <svg className="icon" aria-hidden="true">
            <use href="#arrow" />
          </svg>
        </button>
        <div className="indicators" aria-hidden="true">
          {DECK_TITLES.map((title, position) => (
            <i key={title} className={position === index ? "active" : undefined} />
          ))}
        </div>
        <span className="sr-only" id="deck-status" role="status">
          {`${index + 1} von ${DECK_TITLES.length}: ${DECK_TITLES[index]}`}
        </span>
        <button
          aria-label="Nächste Karte"
          disabled={atEnd}
          onClick={() => moveTo(index + 1)}
        >
          <svg className="icon" aria-hidden="true">
            <use href="#arrow" />
          </svg>
        </button>
      </div>

      <div
        ref={deckRef}
        className="deck"
        role="region"
        aria-label="Lernziele, Rangliste, Community, Zertifikate und Belohnungen"
        tabIndex={compact ? 0 : undefined}
      >
        <article className="card c-third tint rv" style={cardDelay(130)}>
          <h3>Kleine Ziele, große Wirkung.</h3>
          <p>
            Setze dir ein Tagesziel und halte deine Serie am Laufen. Mit
            täglichen Missionen wird Lernen zur Routine.
          </p>
          <div className="streak-week" aria-label="Lernserie dieser Woche">
            {WEEK.map((entry, position) => (
              <div
                key={entry.day}
                className={entry.state === "off" ? undefined : entry.state}
                style={itemDelay(position)}
              >
                <span>
                  {entry.state === "today" ? (
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <path d="M12 2c1 4 5 5.5 5 11a5 5 0 0 1-10 0c0-2.4 1.2-4 2.4-5.2.2 1.7 1 2.7 2.1 3.2C11 8 11 5 12 2Z" />
                    </svg>
                  ) : entry.state === "on" ? (
                    "✓"
                  ) : (
                    "·"
                  )}
                </span>
                {entry.day}
              </div>
            ))}
          </div>
        </article>

        <article className="card c-third dark rv" style={cardDelay(0)}>
          <h3>Die Rangliste.</h3>
          <p>
            Sammle XP beim Üben. Vergleiche deinen Fortschritt jede Woche und
            jeden Monat mit anderen Studierenden.
          </p>
          <div className="league" aria-label="Beispiel-Rangliste">
            {LEAGUE.map((row, position) => (
              <div
                key={row.rank}
                className={row.me ? "me" : undefined}
                style={itemDelay(position)}
              >
                <b>{row.rank}</b>
                <span className="av">{row.initials}</span>
                {row.name}
                <span
                  className="xp"
                  style={row.me ? { color: "#fff" } : undefined}
                >
                  {row.xp}
                </span>
              </div>
            ))}
          </div>
        </article>

        <article className="card c-third rv" style={cardDelay(65)}>
          <h3>Lernen ist ein Teamsport.</h3>
          <p>
            Teile Fragen und Eselsbrücken, kommentiere Beiträge und folge
            anderen Studierenden, um neue Merkhilfen zu entdecken.
          </p>
          <div className="post">
            <div className="who">
              <span className="av">SA</span>
              <span>
                Sara A.<small>Parodontologie</small>
              </span>
            </div>
            <p>
              Meine Eselsbrücke für die Zonen der Pulpa: „Oben Ziehen Zähne
              Kräftig“.
            </p>
            <div className="acts">
              <button
                className={`like${liked ? " on" : ""}`}
                aria-pressed={liked}
                aria-label="Beitrag von Sara A. gefällt mir"
                onClick={() => setLiked((value) => !value)}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M12 21s-8-5.2-8-11.2A4.8 4.8 0 0 1 12 7a4.8 4.8 0 0 1 8 2.8C20 15.8 12 21 12 21Z" />
                </svg>
                <span>{liked ? 25 : 24}</span>
              </button>
              <span>
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  strokeWidth="2.4"
                  aria-hidden="true"
                  {...STROKE}
                >
                  <path d="M4 4h16v12H5.2L4 17.2z" />
                </svg>
                6
              </span>
            </div>
          </div>
        </article>

        <article className="card c-half rv" style={cardDelay(130)}>
          <h3>Ein Zertifikat für jeden Kurs.</h3>
          <p>
            Nach dem Kurs erhältst du ein Zertifikat. Über den eigenen
            Prüf-Link kannst du deinen Abschluss nachweisen.
          </p>
          <div className="cert">
            <span className="seal">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                strokeWidth="2.8"
                aria-hidden="true"
                {...STROKE}
              >
                <path d="M20 6 9 17l-5-5" />
              </svg>
            </span>
            <small>ZERTIFIKAT · ZAHN UNI</small>
            <strong>Endodontologie</strong>
            <span>zahn.uni/zertifikat/ZU-4F8K-2Q</span>
          </div>
        </article>

        <article className="card c-half tint rv" style={cardDelay(0)}>
          <h3>Abzeichen, Herzen &amp; Edelsteine.</h3>
          <p>
            Bei einer falschen Antwort verlierst du ein Herz. Sammle Edelsteine,
            schütze deine Serie und zeige deine Abzeichen im Profil.
          </p>
          <div className="mini-list">
            <div>
              <span className="ic">
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M12 21s-8-5.2-8-11.2A4.8 4.8 0 0 1 12 7a4.8 4.8 0 0 1 8 2.8C20 15.8 12 21 12 21Z" />
                </svg>
              </span>
              Ein neues Herz alle 4 Stunden
            </div>
            <div>
              <span className="ic">
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  strokeWidth="2.6"
                  aria-hidden="true"
                  {...STROKE}
                >
                  <path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z" />
                </svg>
              </span>
              Streak-Schutz rettet einen verpassten Tag
            </div>
            <div>
              <span className="ic">
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  strokeWidth="2.6"
                  aria-hidden="true"
                  {...STROKE}
                >
                  <circle cx="12" cy="9" r="6" />
                  <path d="M8.5 14 7 22l5-3 5 3-1.5-8" />
                </svg>
              </span>
              Abzeichen für Serie, Lektionen &amp; Community
            </div>
          </div>
        </article>
      </div>
    </>
  );
}
