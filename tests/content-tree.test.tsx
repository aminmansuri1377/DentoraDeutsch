// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { RichContent } from "@/features/learning/components/rich-content";
import {
  lessonSequence,
  normalizeLetterAnswer,
  questionBodyContent,
  validLetterBank,
  withoutAnswerOptions,
  type ContentNode,
} from "@/features/learning/content-tree";
afterEach(cleanup);
it("keeps mixed theory/question order while retaining the legacy block-first order", () => {
  expect(
    lessonSequence(
      [{ id: "b", stepPosition: 2 }],
      [{ id: "q", stepPosition: 1 }],
    ).map((entry) => entry.item.id),
  ).toEqual(["q", "b"]);
  expect(
    lessonSequence([{ id: "b" }], [{ id: "q" }]).map((entry) => entry.item.id),
  ).toEqual(["b", "q"]);
});
it("preserves German umlauts and ß tiles and accepts spacing in multi-word answers", () => {
  expect(validLetterBank(Array.from("Straße"), "Straße")).toBe(true);
  expect(validLetterBank(Array.from("ZweiWorte"), "Zwei Worte")).toBe(true);
  expect(validLetterBank(Array.from("ZweiWorteX"), "Zwei Worte")).toBe(false);
  expect(normalizeLetterAnswer("zwei Worte")).toBe(
    normalizeLetterAnswer("ZweiWorte"),
  );
});
it("renders tables, lists, captions and public course images without raw HTML or executable attributes", () => {
  render(
    <RichContent
      value={JSON.stringify([
        { tag: "script", text: "window.executable = true" },
        {
          tag: "p",
          attributes: {
            onclick: "alert(1)",
            style: "background:url(javascript:alert(1))",
          },
          children: [
            { tag: "strong", children: [{ tag: "text", text: "Lehrtext" }] },
          ],
        },
        {
          tag: "table",
          children: [
            {
              tag: "tbody",
              children: [
                {
                  tag: "tr",
                  children: [
                    { tag: "td", children: [{ tag: "text", text: "Befund" }] },
                  ],
                },
              ],
            },
          ],
        },
        {
          tag: "img",
          src: "https://storage.example/coursepics/image.webp",
          alt: "Klinische Abbildung",
        },
        { tag: "img", src: "javascript:alert(1)", alt: "Unsicher" },
      ])}
    />,
  );
  expect(screen.getByRole("table")).toBeTruthy();
  expect(screen.getByRole("img", { name: "Klinische Abbildung" })).toBeTruthy();
  expect(screen.queryByRole("img", { name: "Unsicher" })).toBeNull();
  expect(document.querySelector("script")).toBeNull();
  expect(
    screen.getByText("Lehrtext").parentElement?.getAttribute("onclick"),
  ).toBeNull();
});

const questionText: ContentNode = {
  tag: "p",
  children: [{ tag: "text", text: "Welche Antwort stimmt?" }],
};
const optionList: ContentNode = {
  tag: "div",
  children: ["Richtig", "Falsch"].map((text, index) => ({
    tag: "div",
    children: [
      { tag: "div", children: [{ tag: "text", text: `0${index + 1}` }] },
      { tag: "div", children: [{ tag: "text", text }] },
    ],
  })),
};
it("removes the repeated answer list from imported question bodies", () => {
  expect(
    withoutAnswerOptions([questionText, optionList], ["Richtig", "Falsch"]),
  ).toEqual([questionText]);
  expect(
    questionBodyContent(JSON.stringify([questionText, optionList]), [
      "Richtig",
      "Falsch",
    ]),
  ).toBe(JSON.stringify([questionText]));
  expect(
    questionBodyContent(JSON.stringify([optionList]), ["Richtig", "Falsch"]),
  ).toBeNull();
});
it("keeps question bodies that do not repeat every answer", () => {
  const note: ContentNode = {
    tag: "p",
    children: [
      { tag: "text", text: "Richtig ist hier nur eine von zwei Antworten." },
    ],
  };
  expect(
    withoutAnswerOptions([questionText, note], ["Richtig", "Falsch"]),
  ).toEqual([questionText, note]);
  expect(withoutAnswerOptions([questionText], ["Richtig", "Falsch"])).toEqual([
    questionText,
  ]);
});
