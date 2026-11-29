import { safeContentUrl } from "../content-tree";
export type ReferenceView = {
  id: string;
  blockId?: string | null;
  title: string;
  citation: string;
  url: string;
  locator: string;
  kind?: string;
  reviewNote: string;
};
export function LessonReferences({
  references,
}: {
  references: ReferenceView[];
}) {
  const seen = new Set<string>();
  references = references.filter((reference) => {
    const key = JSON.stringify([
      reference.url,
      reference.citation,
      reference.locator,
    ]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (!references.length) return null;
  const notes = [
    ...new Set(
      references.map((reference) => reference.reviewNote).filter(Boolean),
    ),
  ];
  return (
    <section className="lesson-literature" aria-label="Fachliteratur zum Thema">
      <h3>Fachliteratur zum Thema</h3>
      <ul>
        {references.map((reference) => (
          <li key={reference.id}>
            {safeContentUrl(reference.url) ? (
              <a
                href={safeContentUrl(reference.url)}
                target="_blank"
                rel="noopener noreferrer"
              >
                {reference.citation || reference.title} ↗
              </a>
            ) : (
              reference.citation || reference.title
            )}
            {reference.locator && <small>{reference.locator}</small>}
          </li>
        ))}
      </ul>
      {notes.map((note) => (
        <p className="muted small" key={note}>
          {note}
        </p>
      ))}
    </section>
  );
}
