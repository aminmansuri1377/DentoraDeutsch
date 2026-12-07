"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { GoalsPage } from "./goals-page";
import { LeaderboardPage } from "./leaderboard-page";
import { GOALS_TABS, goalsHref, goalsTab, type GoalsTab } from "./goals-tabs";

/** One bottom-navigation item for goals; the league is its second tab. */
export function GamificationPage() {
  const router = useRouter(),
    params = useSearchParams();
  const paramTab = goalsTab(params.get("tab"));
  const [tab, setTab] = useState<GoalsTab>(paramTab);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  // Back/forward and manual links only touch the query, never the local state.
  useEffect(() => setTab(paramTab), [paramTab]);
  function select(next: GoalsTab) {
    if (next === tab) return;
    setTab(next);
    router.push(goalsHref(next), { scroll: false });
  }
  function move(event: React.KeyboardEvent<HTMLButtonElement>) {
    const current = GOALS_TABS.findIndex(([value]) => value === tab);
    const next =
      event.key === "ArrowRight"
        ? (current + 1) % GOALS_TABS.length
        : event.key === "ArrowLeft"
          ? (current - 1 + GOALS_TABS.length) % GOALS_TABS.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? GOALS_TABS.length - 1
              : -1;
    if (next < 0) return;
    event.preventDefault();
    select(GOALS_TABS[next][0]);
    buttons.current[next]?.focus();
  }
  return (
    <>
      <div className="goal-tabs">
        <div
          className="goal-tabs-segment"
          role="tablist"
          aria-label="Ziele und Rangliste"
        >
          {GOALS_TABS.map(([value, label], index) => (
            <button
              key={value}
              id={`ziel-tab-${value}`}
              ref={(node) => {
                buttons.current[index] = node;
              }}
              type="button"
              role="tab"
              aria-selected={tab === value}
              aria-controls={`ziel-panel-${value}`}
              tabIndex={tab === value ? 0 : -1}
              onClick={() => select(value)}
              onKeyDown={move}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div
        id={`ziel-panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`ziel-tab-${tab}`}
      >
        {tab === "rangliste" ? <LeaderboardPage /> : <GoalsPage />}
      </div>
    </>
  );
}
