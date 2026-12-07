// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const nav = vi.hoisted(() => ({
  push: vi.fn(),
  params: new URLSearchParams(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push }),
  useSearchParams: () => nav.params,
}));
vi.mock("@/features/gamification/goals-page", () => ({
  GoalsPage: () => <p>Ziele Inhalt</p>,
}));
vi.mock("@/features/gamification/leaderboard-page", () => ({
  LeaderboardPage: () => <p>Rangliste Inhalt</p>,
}));

import { GamificationPage } from "../src/features/gamification/gamification-page";
import {
  goalsHref,
  goalsTab,
  leaderboardRedirectTarget,
} from "../src/features/gamification/goals-tabs";

beforeEach(() => {
  nav.push.mockClear();
  nav.params = new URLSearchParams();
});
afterEach(cleanup);

it("parses the tab parameter and falls back to goals", () => {
  expect(goalsTab("rangliste")).toBe("rangliste");
  expect(goalsTab(["rangliste"])).toBe("rangliste");
  expect(goalsTab("ziele")).toBe("ziele");
  expect(goalsTab("unbekannt")).toBe("ziele");
  expect(goalsTab(undefined)).toBe("ziele");
  expect(goalsHref("ziele")).toBe("/ziele");
  expect(goalsHref("rangliste")).toBe("/ziele?tab=rangliste");
});

it("keeps other query parameters on the legacy leaderboard redirect", () => {
  expect(leaderboardRedirectTarget({})).toBe("/ziele?tab=rangliste");
  expect(leaderboardRedirectTarget({ utm_source: "mail", tab: "ziele" })).toBe(
    "/ziele?tab=rangliste&utm_source=mail",
  );
  expect(leaderboardRedirectTarget({ a: ["1", "2"] })).toBe(
    "/ziele?tab=rangliste&a=1&a=2",
  );
});

it("opens the goals tab by default and renders only that content", () => {
  render(<GamificationPage />);
  expect(
    screen.getByRole("tab", { name: "Ziele" }).getAttribute("aria-selected"),
  ).toBe("true");
  expect(
    screen
      .getByRole("tab", { name: "Rangliste" })
      .getAttribute("aria-selected"),
  ).toBe("false");
  expect(screen.getByRole("tabpanel").textContent).toBe("Ziele Inhalt");
});

it("opens the leaderboard for a known tab and goals for unknown values", () => {
  nav.params = new URLSearchParams("tab=rangliste");
  render(<GamificationPage />);
  expect(screen.getByRole("tabpanel").textContent).toBe("Rangliste Inhalt");
  cleanup();
  nav.params = new URLSearchParams("tab=unbekannt");
  render(<GamificationPage />);
  expect(screen.getByRole("tabpanel").textContent).toBe("Ziele Inhalt");
});

it("switches content and writes the tab into the URL", () => {
  render(<GamificationPage />);
  fireEvent.click(screen.getByRole("tab", { name: "Rangliste" }));
  expect(nav.push).toHaveBeenCalledWith("/ziele?tab=rangliste", {
    scroll: false,
  });
  expect(screen.getByRole("tabpanel").textContent).toBe("Rangliste Inhalt");
  expect(
    screen
      .getByRole("tab", { name: "Rangliste" })
      .getAttribute("aria-selected"),
  ).toBe("true");
  fireEvent.click(screen.getByRole("tab", { name: "Ziele" }));
  expect(nav.push).toHaveBeenLastCalledWith("/ziele", { scroll: false });
  expect(screen.getByRole("tabpanel").textContent).toBe("Ziele Inhalt");
});

it("moves between tabs with the arrow keys and Home/End", () => {
  render(<GamificationPage />);
  fireEvent.keyDown(screen.getByRole("tab", { name: "Ziele" }), {
    key: "ArrowRight",
  });
  expect(nav.push).toHaveBeenCalledWith("/ziele?tab=rangliste", {
    scroll: false,
  });
  expect(screen.getByRole("tabpanel").textContent).toBe("Rangliste Inhalt");
  fireEvent.keyDown(screen.getByRole("tab", { name: "Rangliste" }), {
    key: "Home",
  });
  expect(nav.push).toHaveBeenLastCalledWith("/ziele", { scroll: false });
  fireEvent.keyDown(screen.getByRole("tab", { name: "Ziele" }), {
    key: "End",
  });
  expect(screen.getByRole("tabpanel").textContent).toBe("Rangliste Inhalt");
});

it("follows browser back/forward changes to the query", () => {
  const { rerender } = render(<GamificationPage />);
  expect(screen.getByRole("tabpanel").textContent).toBe("Ziele Inhalt");
  nav.params = new URLSearchParams("tab=rangliste");
  rerender(<GamificationPage />);
  expect(screen.getByRole("tabpanel").textContent).toBe("Rangliste Inhalt");
  nav.params = new URLSearchParams();
  rerender(<GamificationPage />);
  expect(screen.getByRole("tabpanel").textContent).toBe("Ziele Inhalt");
});
