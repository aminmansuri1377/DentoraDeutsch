import { expect, it } from "vitest";
import {
  absoluteAppUrl,
  appOrigin,
  learnerLessonPath,
  panelRecordPath,
} from "../src/server/report/links";

it("points at the exact learner step and falls back to the lesson", () => {
  expect(learnerLessonPath("abc", 3)).toBe("/lektion/abc?schritt=3");
  expect(learnerLessonPath("abc", null)).toBe("/lektion/abc");
  expect(learnerLessonPath("abc", 0)).toBe("/lektion/abc");
  expect(learnerLessonPath("a/b", 1)).toBe("/lektion/a%2Fb?schritt=1");
});

it("builds absolute app links from the configured origin only", () => {
  expect(appOrigin({ AUTH_URL: "https://learn.example.com/pfad" })).toBe(
    "https://learn.example.com",
  );
  expect(appOrigin({ APP_URL: "https://app.example.com" })).toBe(
    "https://app.example.com",
  );
  expect(appOrigin({ AUTH_URL: "ftp://example.com" })).toBe("");
  expect(appOrigin({ AUTH_URL: "https://user:pw@example.com" })).toBe("");
  expect(appOrigin({ AUTH_URL: "nonsense" })).toBe("");
  expect(
    absoluteAppUrl("/lektion/x?schritt=2", { AUTH_URL: "https://zahn.test" }),
  ).toBe("https://zahn.test/lektion/x?schritt=2");
  expect(absoluteAppUrl("/lektion/x", {})).toBe("/lektion/x");
});

it("encodes panel record deep links", () => {
  expect(panelRecordPath("LessonBlock", "a+b/c=")).toBe(
    "/panel/LessonBlock?key=a%2Bb%2Fc%3D",
  );
});
