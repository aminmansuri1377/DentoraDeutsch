import { expect, it } from "vitest";
import {
  searchActive,
  searchHref,
  searchTerm,
} from "../src/features/learning/search";

it("reads the query parameter and reduces repeated values", () => {
  expect(searchTerm("Karies")).toBe("Karies");
  expect(searchTerm(["Karies", "extra"])).toBe("Karies");
  expect(searchTerm(undefined)).toBe("");
  expect(searchTerm("  Karies  ")).toBe("Karies");
});

it("needs at least two characters before a search runs", () => {
  expect(searchActive("a")).toBe(false);
  expect(searchActive(" a ")).toBe(false);
  expect(searchActive("ab")).toBe(true);
});

it("keeps the term in the URL and removes it when cleared", () => {
  expect(searchHref("")).toBe("/lernen");
  expect(searchHref(" a ")).toBe("/lernen");
  expect(searchHref("Karies")).toBe("/lernen?q=Karies");
  expect(searchHref("Zahn & Kiefer")).toBe("/lernen?q=Zahn%20%26%20Kiefer");
  expect(searchHref("Krümmung")).toBe("/lernen?q=Kr%C3%BCmmung");
});
