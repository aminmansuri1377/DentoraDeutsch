// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const nav = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  params: new URLSearchParams(),
}));
const hits = vi.hoisted(() => ({
  result: (query: string) =>
    query === "Karies"
      ? {
          courses: [
            {
              id: "course-1",
              title: "Karies Kurs",
              specialtyTitle: "Konservierende Zahnheilkunde",
              locked: false,
              access: "FREE",
            },
          ],
          chapters: [],
          lessons: [
            {
              id: "lesson-1",
              title: "Karies Lektion",
              available: true,
              chapterId: "chapter-1",
              chapterTitle: "Kapitel 1",
              courseId: "course-1",
              courseTitle: "Karies Kurs",
              specialtyTitle: "Konservierende Zahnheilkunde",
            },
          ],
        }
      : { courses: [], chapters: [], lessons: [] },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, push: nav.push }),
  useSearchParams: () => nav.params,
}));
vi.mock("@/trpc/provider", () => ({
  useTRPC: () => ({
    learning: {
      search: {
        queryOptions: (input: { query: string }) => ({
          queryKey: ["learning", "search", input],
          queryFn: async () => hits.result(input.query),
        }),
      },
    },
  }),
}));

import { LearningSearch } from "../src/features/learning/components/learning-search";

const onPick = vi.fn();

beforeEach(() => {
  nav.replace.mockClear();
  nav.push.mockClear();
  nav.params = new URLSearchParams();
  onPick.mockClear();
});
afterEach(cleanup);

function renderSearch() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <LearningSearch onPick={onPick} />
    </QueryClientProvider>,
  );
}

it("writes the term into the URL and shows grouped results", async () => {
  renderSearch();
  const input = screen.getByRole("searchbox");
  fireEvent.change(input, { target: { value: "Karies" } });

  await waitFor(() =>
    expect(nav.replace).toHaveBeenLastCalledWith("/lernen?q=Karies", {
      scroll: false,
    }),
  );
  expect(await screen.findByText("Karies Kurs")).toBeTruthy();
  expect(screen.getByText("Kurse")).toBeTruthy();
  expect(screen.getByText("Lektionen")).toBeTruthy();
  expect(
    screen.getByText("Konservierende Zahnheilkunde › Karies Kurs › Kapitel 1"),
  ).toBeTruthy();

  fireEvent.click(screen.getByText("Karies Lektion"));
  expect(nav.push).toHaveBeenCalledWith("/lektion/lesson-1");
});

it("shows the empty state and clears the term with Escape", async () => {
  renderSearch();
  const input = screen.getByRole("searchbox");
  fireEvent.change(input, { target: { value: "xyz" } });

  expect(await screen.findByText("Keine Treffer für „xyz“")).toBeTruthy();
  fireEvent.keyDown(input, { key: "Escape" });
  expect(nav.replace).toHaveBeenLastCalledWith("/lernen", { scroll: false });
  expect((input as HTMLInputElement).value).toBe("");
});
