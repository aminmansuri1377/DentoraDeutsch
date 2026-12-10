// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  params: new URLSearchParams(),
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
          queryFn: async () => ({ courses: [], chapters: [], lessons: [] }),
        }),
      },
    },
  }),
}));

import { LearningSearch } from "../src/features/learning/components/learning-search";

const onPick = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  nav.replace.mockClear();
  nav.push.mockClear();
  nav.params = new URLSearchParams();
  onPick.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function element() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return (
    <QueryClientProvider client={client}>
      <LearningSearch onPick={onPick} />
    </QueryClientProvider>
  );
}

it("writes the URL once after typing stops, not on every keystroke", () => {
  render(element());
  const input = screen.getByRole("searchbox") as HTMLInputElement;

  fireEvent.change(input, { target: { value: "Ka" } });
  fireEvent.change(input, { target: { value: "Kar" } });
  fireEvent.change(input, { target: { value: "Karies" } });
  expect(nav.replace).not.toHaveBeenCalled();

  act(() => {
    vi.advanceTimersByTime(299);
  });
  expect(nav.replace).not.toHaveBeenCalled();

  act(() => {
    vi.advanceTimersByTime(1);
  });
  expect(nav.replace).toHaveBeenCalledTimes(1);
  expect(nav.replace).toHaveBeenCalledWith("/lernen?q=Karies", {
    scroll: false,
  });
  expect(input.value).toBe("Karies");
});

it("clears the URL at once, without waiting for the debounce", () => {
  render(element());
  const input = screen.getByRole("searchbox") as HTMLInputElement;

  fireEvent.change(input, { target: { value: "Karies" } });
  act(() => {
    vi.advanceTimersByTime(300);
  });
  expect(nav.replace).toHaveBeenLastCalledWith("/lernen?q=Karies", {
    scroll: false,
  });
  nav.replace.mockClear();

  fireEvent.keyDown(input, { key: "Escape" });
  expect(input.value).toBe("");
  expect(nav.replace).toHaveBeenCalledTimes(1);
  expect(nav.replace).toHaveBeenCalledWith("/lernen", { scroll: false });

  act(() => {
    vi.advanceTimersByTime(300);
  });
  expect(nav.replace).toHaveBeenCalledTimes(1);
});

it("keeps the URL to input sync for back and forward", () => {
  nav.params = new URLSearchParams("q=Karies");
  const { rerender } = render(element());
  const input = screen.getByRole("searchbox") as HTMLInputElement;
  expect(input.value).toBe("Karies");

  nav.params = new URLSearchParams("q=Zahn");
  rerender(element());
  expect(input.value).toBe("Zahn");

  act(() => {
    vi.advanceTimersByTime(300);
  });
  expect(nav.replace).not.toHaveBeenCalled();
});
