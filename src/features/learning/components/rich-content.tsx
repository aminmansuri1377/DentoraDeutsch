import { createElement, Fragment } from "react";
import {
  contentText,
  parseContent,
  safeContentUrl,
  type ContentNode,
} from "../content-tree";

const tags = new Set([
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "sub",
  "sup",
  "ul",
  "ol",
  "li",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "figure",
  "figcaption",
  "blockquote",
  "pre",
  "code",
  "br",
  "hr",
  "span",
  "div",
]);
function renderNodes(nodes: ContentNode[], depth = 0): React.ReactNode {
  if (depth > 40) return null;
  return nodes.map((node, index) => {
    if (!node || typeof node !== "object") return null;
    if (node.tag === "text")
      return <Fragment key={index}>{node.text}</Fragment>;
    if (node.tag === "img") {
      const src = safeContentUrl(node.src);
      return src ? (
        <img
          key={index}
          src={src}
          alt={node.alt ?? "Abbildung zur Lektion"}
          className="study-image"
          loading="lazy"
        />
      ) : null;
    }
    // Never render arbitrary HTML, scripts, styles or event handlers from imported data.
    if (!tags.has(node.tag)) return null;
    const props: Record<string, unknown> = { key: index };
    const attributes = node.attributes ?? {};
    if (["ltr", "rtl", "auto"].includes(attributes.dir))
      props.dir = attributes.dir;
    if (["td", "th"].includes(node.tag)) {
      for (const [html, react] of [
        ["colspan", "colSpan"],
        ["rowspan", "rowSpan"],
      ])
        if (/^[1-9]\d?$/.test(attributes[html] ?? ""))
          props[react] = Number(attributes[html]);
    }
    const children = renderNodes(node.children ?? [], depth + 1);
    if (node.tag === "br" || node.tag === "hr")
      return createElement(node.tag, props);
    // Some translated tables are encoded as pipe-separated paragraph text.
    const text = contentText(node.children ?? []);
    if (node.tag === "p" && /^\s*\|.+\|\s*\n\|\s*:?-/.test(text)) {
      const rows = text
        .trim()
        .split("\n")
        .filter((line) => !/^\|[\s|:-]+\|$/.test(line));
      return (
        <div key={index} className="content-table">
          <table>
            <tbody>
              {rows.map((row, i) => (
                <tr key={i}>
                  {row
                    .replace(/^\||\|$/g, "")
                    .split("|")
                    .map((cell, j) =>
                      i === 0 ? (
                        <th key={j}>{cell.trim()}</th>
                      ) : (
                        <td key={j}>{cell.trim()}</td>
                      ),
                    )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    const element = createElement(
      node.tag === "h1" ? "h2" : node.tag,
      props,
      node.text,
      children,
    );
    return node.tag === "table" ? (
      <div key={index} className="content-table">
        {element}
      </div>
    ) : (
      element
    );
  });
}
export function RichContent({
  value,
  fallback = "",
}: {
  value?: string | null;
  fallback?: string;
}) {
  const nodes = parseContent(value);
  return (
    <div className="rich-content">
      {nodes ? (
        renderNodes(nodes)
      ) : (
        <p className="lesson-text">{fallback || value}</p>
      )}
    </div>
  );
}
