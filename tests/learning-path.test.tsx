// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  LearningDashboard,
  type CourseView,
} from "../src/features/learning/components/learning-dashboard";
import { pathState } from "../src/features/learning/path-state";
vi.mock("next/image", () => ({
  default: ({ priority, ...props }: any) => <img {...props} />,
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
// The search bar needs the trpc and query providers; it has its own test.
vi.mock("@/features/learning/components/learning-search", () => ({
  LearningSearch: () => null,
}));
const course: CourseView = {
  id: "endo",
  title: "Endodontologie",
  description: "",
  access: "FREE",
  chapters: [
    {
      id: "one",
      title: "Pulpa",
      lessons: [
        { id: "a", title: "Erste Lektion", minutes: 5, done: false },
        { id: "b", title: "Zweite Lektion", minutes: 5, done: false },
      ],
    },
    {
      id: "two",
      title: "Dentin",
      lessons: [{ id: "c", title: "Dritte Lektion", minutes: 5, done: false }],
    },
  ],
};
afterEach(() => {
  cleanup();
  sessionStorage.clear();
});
it("shows one current step and disables later lessons across chapter boundaries", () => {
  render(<LearningDashboard courses={[course]} />);
  expect(
    screen
      .getByRole("link", { name: "Erste Lektion – Starten" })
      .getAttribute("aria-current"),
  ).toBe("step");
  expect(
    (
      screen.getByRole("button", {
        name: "Zweite Lektion – Gesperrt",
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  expect(
    (
      screen.getByRole("button", {
        name: "Dritte Lektion – Gesperrt",
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  expect(screen.getAllByText("Hier geht’s weiter!")).toHaveLength(1);
});
it("moves the mascot after completion and allows replay", () => {
  const { rerender } = render(<LearningDashboard courses={[course]} />);
  const updated = structuredClone(course);
  updated.chapters[0].lessons[0].done = true;
  rerender(<LearningDashboard courses={[updated]} />);
  expect(
    screen
      .getByRole("link", { name: "Zweite Lektion – Starten" })
      .getAttribute("aria-current"),
  ).toBe("step");
  expect(
    screen.getByRole("link", { name: "Erste Lektion – Wiederholen" }),
  ).toBeTruthy();
  expect(screen.getAllByText("Hier geht’s weiter!")).toHaveLength(1);
});
it("wraps category arrows and remembers the selected course without mixing progress", () => {
  const second = {
    ...course,
    id: "child",
    title: "Kinderzahnheilkunde",
    chapters: [],
  };
  render(<LearningDashboard courses={[course, second]} />);
  fireEvent.click(
    screen.getByRole("button", {
      name: "Nächstes Fachgebiet: Kinderzahnheilkunde",
    }),
  );
  expect(
    screen.getByRole("heading", { name: "Kinderzahnheilkunde" }),
  ).toBeTruthy();
  expect(sessionStorage.getItem("dentora.learning.course")).toBe("child");
  expect(screen.queryByText("Hier geht’s weiter!")).toBeNull();
  fireEvent.click(
    screen.getByRole("button", { name: "Nächstes Fachgebiet: Endodontologie" }),
  );
  expect(
    screen.getByRole("link", { name: "Erste Lektion – Starten" }),
  ).toBeTruthy();
});
it("never offers an unfinished content draft as playable", () => {
  const draft = structuredClone(course);
  draft.chapters[0].lessons[0].available = false;
  expect(pathState(draft).currentId).toBeUndefined();
  render(<LearningDashboard courses={[draft]} />);
  expect(screen.queryByRole("link")).toBeNull();
  expect(
    (
      screen.getByRole("button", {
        name: "Erste Lektion – In Vorbereitung",
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
});

it("opens later published lessons for review while keeping a single current step and real completion counts", () => {
  const review = structuredClone(course);
  review.reviewMode = true;
  review.chapters[0].lessons[0].done = true;
  const { rerender } = render(<LearningDashboard courses={[review]} />);
  expect(
    screen
      .getByRole("link", { name: "Zweite Lektion – Starten" })
      .getAttribute("aria-current"),
  ).toBe("step");
  expect(
    screen
      .getByRole("link", { name: "Dritte Lektion – Starten" })
      .getAttribute("href"),
  ).toBe("/lektion/c");
  expect(screen.getAllByText("Hier geht’s weiter!")).toHaveLength(1);
  expect(screen.getByText("1 von 3 Lektionen abgeschlossen")).toBeTruthy();
  expect(
    Number(
      screen
        .getByRole("progressbar", { name: "Fortschritt im Fachgebiet" })
        .getAttribute("aria-valuenow"),
    ),
  ).toBeCloseTo(100 / 3);
  review.reviewMode = false;
  rerender(<LearningDashboard courses={[review]} />);
  expect(
    (
      screen.getByRole("button", {
        name: "Dritte Lektion – Gesperrt",
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
});

it("skips unavailable drafts when choosing the review step without making drafts playable", () => {
  const review = structuredClone(course);
  review.reviewMode = true;
  review.chapters[0].lessons[0].available = false;
  render(<LearningDashboard courses={[review]} />);
  expect(
    (
      screen.getByRole("button", {
        name: "Erste Lektion – In Vorbereitung",
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  expect(
    screen
      .getByRole("link", { name: "Zweite Lektion – Starten" })
      .getAttribute("aria-current"),
  ).toBe("step");
  expect(
    screen.getByRole("link", { name: "Dritte Lektion – Starten" }),
  ).toBeTruthy();
});

it("updates the course progress region when switching courses", () => {
  const first = structuredClone(course);
  first.chapters[0].lessons[0].done = true;
  const second = {
    ...course,
    id: "second",
    title: "Parodontologie",
    chapters: [course.chapters[1]],
  };
  render(<LearningDashboard courses={[first, second]} />);
  expect(
    screen.getByRole("region", { name: "Lernfortschritt: Endodontologie" }),
  ).toBeTruthy();
  expect(screen.getByText("1 von 3 Lektionen abgeschlossen")).toBeTruthy();
  fireEvent.click(
    screen.getByRole("button", { name: "Nächstes Fachgebiet: Parodontologie" }),
  );
  expect(
    screen.getByRole("region", { name: "Lernfortschritt: Parodontologie" }),
  ).toBeTruthy();
  expect(screen.getByText("0 von 1 Lektionen abgeschlossen")).toBeTruthy();
  expect(
    screen
      .getByRole("progressbar", { name: "Fortschritt im Fachgebiet" })
      .getAttribute("aria-valuenow"),
  ).toBe("0");
});
