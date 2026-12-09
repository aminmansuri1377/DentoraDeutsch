/** Stored as JSON text so both the curriculum editor and the generic panel can edit it. */
export type ContentNode = {
  tag: string;
  text?: string;
  src?: string;
  alt?: string;
  assetPath?: string;
  attributes?: Record<string, string>;
  children?: ContentNode[];
};
export function parseContent(value?: string | null): ContentNode[] | undefined {
  if (!value) return;
  try {
    const nodes: unknown = JSON.parse(value);
    let count = 0;
    const valid = (items: unknown, depth = 0): items is ContentNode[] =>
      Array.isArray(items) &&
      depth <= 45 &&
      items.every((item) => {
        if (
          ++count > 50000 ||
          !item ||
          typeof item !== "object" ||
          typeof item.tag !== "string"
        )
          return false;
        for (const field of ["text", "src", "alt"])
          if (item[field] !== undefined && typeof item[field] !== "string")
            return false;
        if (
          item.attributes &&
          (typeof item.attributes !== "object" ||
            Array.isArray(item.attributes) ||
            !Object.values(item.attributes).every(
              (attribute) => typeof attribute === "string",
            ))
        )
          return false;
        return item.children === undefined || valid(item.children, depth + 1);
      });
    if (valid(nodes)) return nodes;
  } catch {
    /* Legacy plain text remains supported. */
  }
}
export function contentText(nodes: ContentNode[]): string {
  return nodes
    .map((node) => [node.text ?? "", contentText(node.children ?? [])].join(""))
    .join("");
}
export function safeContentUrl(value?: string | null) {
  if (!value) return undefined;
  if (/^\/(?!\/)/.test(value) && !/[\\\u0000-\u001f]/.test(value)) return value;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password)
      return url.href;
  } catch {
    /* Invalid URLs are omitted. */
  }
}
export function normalizeLetterAnswer(value: string) {
  return value
    .normalize("NFC")
    .trim()
    .replace(/\s+/g, "")
    .toLocaleUpperCase("de-DE");
}
export function letterTiles(answer: string): string[] {
  return Array.from(answer.normalize("NFC").replace(/\s+/g, ""));
}
export function validLetterBank(tiles: string[], answer: string) {
  // Compare before case expansion: German ß is one tile, SS is two.
  const bag = (value: string) =>
    Array.from(
      value.normalize("NFC").replace(/\s+/g, "").toLocaleLowerCase("de-DE"),
    )
      .sort()
      .join("");
  return (
    tiles.every((tile) => Array.from(tile.normalize("NFC")).length === 1) &&
    bag(tiles.join("")) === bag(answer)
  );
}
export type PositionedContent = {
  id: string;
  position?: number;
  stepPosition?: number | null;
};
export function lessonSequence<
  T extends PositionedContent,
  Q extends PositionedContent,
>(blocks: T[], questions: Q[]) {
  const fallback = Math.max(
    0,
    ...blocks.map((block, i) => block.stepPosition ?? i + 1),
  );
  return [
    ...blocks.map((block, i) => ({
      type: "block" as const,
      item: block,
      position: block.stepPosition ?? i + 1,
    })),
    ...questions.map((question, i) => ({
      type: "question" as const,
      item: question,
      position: question.stepPosition ?? fallback + i + 1,
    })),
  ].sort((a, b) => a.position - b.position);
}

const normalizeOptionText = (value: string) =>
  value.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
const optionLabel = /^(?:(?:\d{1,2}|[a-zäöüß])[.)\-:]\s*|\d{1,2}\s+)/;
const withoutOptionLabel = (value: string) =>
  normalizeOptionText(value).replace(optionLabel, "");
/** One wrapper node that holds a numbered row for each answer. */
function isAnswerList(node: ContentNode, options: string[]) {
  const children = node.children ?? [];
  if (children.length < options.length) return false;
  const text = normalizeOptionText(contentText([node]));
  if (!options.every((option) => text.includes(option))) return false;
  const rows = children.filter((child) =>
    options.some((option) =>
      normalizeOptionText(contentText([child])).includes(option),
    ),
  );
  return rows.length >= options.length;
}
/** Separate sibling nodes that each repeat one answer, in order. */
function isAnswerRows(nodes: ContentNode[], options: string[]) {
  if (nodes.length < options.length) return false;
  const tail = nodes.slice(nodes.length - options.length);
  return options.every((option, index) => {
    const text = normalizeOptionText(contentText([tail[index]]));
    return text === option || withoutOptionLabel(text) === option;
  });
}
/**
 * Imported question bodies repeat the answer list in their rich content.
 * The player renders the options itself, so the trailing copy is removed.
 */
export function withoutAnswerOptions(
  nodes: ContentNode[],
  optionTexts: string[],
): ContentNode[] {
  const options = optionTexts.map(normalizeOptionText).filter(Boolean);
  const body = [...nodes];
  while (options.length >= 2 && body.length) {
    if (isAnswerList(body[body.length - 1], options)) body.pop();
    else if (isAnswerRows(body, options))
      body.splice(body.length - options.length);
    else break;
  }
  return body;
}
export function questionBodyContent(
  value: string | null | undefined,
  optionTexts: string[],
) {
  const nodes = parseContent(value);
  if (!nodes?.length) return null;
  const body = withoutAnswerOptions(nodes, optionTexts);
  return body.length ? JSON.stringify(body) : null;
}
