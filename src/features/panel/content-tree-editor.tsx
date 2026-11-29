"use client";
import {
  contentText,
  parseContent,
  type ContentNode,
} from "@/features/learning/content-tree";
import { RichContent } from "@/features/learning/components/rich-content";
import { CourseImageUpload } from "./course-image-upload";
type Leaf = { path: number[]; node: ContentNode };
function leaves(nodes: ContentNode[], prefix: number[] = []): Leaf[] {
  return nodes.flatMap((node, index) =>
    node.tag === "img" ||
    (node.tag === "text" && (node.text?.trim() || node.text === ""))
      ? [{ node, path: [...prefix, index] }]
      : leaves(node.children ?? [], [...prefix, index]),
  );
}
export function ContentTreeEditor({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const nodes = parseContent(value) ?? [];
  function update(path: number[], change: Partial<ContentNode> | null) {
    const next = structuredClone(nodes);
    let list = next;
    for (const index of path.slice(0, -1)) list = list[index].children!;
    const index = path[path.length - 1];
    if (change) Object.assign(list[index], change);
    else list.splice(index, 1);
    onChange(JSON.stringify(next));
  }
  return (
    <div className="content-tree-editor">
      {value && !parseContent(value) && (
        <p role="alert">
          Der vorhandene Inhalt ist kein gültiger Inhaltsbaum. Bitte in der
          Textansicht korrigieren.
        </p>
      )}
      <details>
        <summary>Vorschau</summary>
        <RichContent value={value} />
      </details>
      {nodes.map((node, index) => {
        const fields = leaves([node]);
        if (!fields.length) return null;
        return (
          <details key={index} className="content-node-editor">
            <summary>
              {node.tag === "img"
                ? "Abbildung"
                : contentText([node]).trim().slice(0, 100) ||
                  "Abschnitt mit Abbildung"}
            </summary>
            {fields.map(({ node: leaf, path }, fieldIndex) => {
              const actual = [index, ...path.slice(1)];
              return leaf.tag === "img" ? (
                <div key={path.join(".")}>
                  <CourseImageUpload
                    value={leaf.src}
                    onChange={(src) => update(actual, { src })}
                  />
                  <label>
                    Bildbeschreibung
                    <input
                      value={leaf.alt ?? ""}
                      onChange={(event) =>
                        update(actual, { alt: event.target.value })
                      }
                    />
                  </label>
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => update(actual, null)}
                  >
                    Abbildung entfernen
                  </button>
                </div>
              ) : (
                <label key={path.join(".")}>
                  Text {fieldIndex + 1}
                  <textarea
                    value={leaf.text ?? ""}
                    rows={3}
                    onChange={(event) =>
                      update(actual, { text: event.target.value })
                    }
                  />
                </label>
              );
            })}
            <div className="content-node-actions">
              <button
                type="button"
                disabled={index === 0}
                onClick={() => {
                  const next = [...nodes];
                  [next[index - 1], next[index]] = [
                    next[index],
                    next[index - 1],
                  ];
                  onChange(JSON.stringify(next));
                }}
              >
                Nach oben
              </button>
              <button
                type="button"
                disabled={index === nodes.length - 1}
                onClick={() => {
                  const next = [...nodes];
                  [next[index + 1], next[index]] = [
                    next[index],
                    next[index + 1],
                  ];
                  onChange(JSON.stringify(next));
                }}
              >
                Nach unten
              </button>
              <button type="button" onClick={() => update([index], null)}>
                Abschnitt entfernen
              </button>
            </div>
          </details>
        );
      })}
      <div className="content-node-actions">
        <button
          type="button"
          onClick={() =>
            onChange(
              JSON.stringify([
                ...nodes,
                { tag: "p", children: [{ tag: "text", text: "Neuer Absatz" }] },
              ]),
            )
          }
        >
          Absatz ergänzen
        </button>
        <CourseImageUpload
          preview={false}
          onChange={(src) =>
            onChange(
              JSON.stringify([
                ...nodes,
                {
                  tag: "figure",
                  children: [{ tag: "img", src, alt: "Abbildung zur Lektion" }],
                },
              ]),
            )
          }
        />
      </div>
      <details>
        <summary>Inhaltsbaum bearbeiten (JSON)</summary>
        <textarea
          aria-label="Inhaltsbaum (JSON)"
          value={value}
          rows={8}
          onChange={(event) => onChange(event.target.value)}
        />
      </details>
    </div>
  );
}
