import { readFile, readdir, realpath } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve, join, relative, isAbsolute } from "node:path";
import {
  contentText,
  safeContentUrl,
  validLetterBank,
  withoutAnswerOptions,
  type ContentNode,
} from "../../src/features/learning/content-tree";

export const GERMAN_TOPICS = [
  "endodontics",
  "restorative",
  "periodontics",
  "pediatric-dentistry",
  "orthodontics",
  "implant-surgery",
  "implant-prosthetics",
  "fixed-prosthodontics",
  "oral-maxillofacial-radiology",
  "oral-maxillofacial-surgery",
  "dentcast",
  "dental-emergencies-systemic-diseases",
  "local-anesthesia",
  "isolation-rubber-dam",
] as const;
const NOTE =
  "Die Literaturauswahl ist themenbezogen. Eine vollständige Prüfung aller Aussagen dieses Lerntexts anhand der Originalquellen steht noch aus.";
export const hash = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
export const stableId = (...parts: (string | number)[]) =>
  `de_${hash(JSON.stringify(parts)).slice(0, 32)}`;
export type SourceOption = {
  key: string;
  position: number;
  text: string;
  content?: ContentNode[];
};
export type SourceStep = {
  id: string;
  position: number;
  kind: string;
  questionType: string;
  prompt: string;
  content: ContentNode[];
  options: SourceOption[];
  jumble?: { tiles: { text: string; position: number }[] };
  answer?: {
    status: string;
    correctText?: string;
    correctOptionTexts?: string[];
    explanation?: string;
    content?: ContentNode[];
  } | null;
};
export type SourceLesson = {
  id: string;
  title: string;
  specialtyKey: string;
  specialtyName: string;
  chapterId: string;
  chapterTitle: string;
  chapterPosition: number;
  lessonPosition: number;
  steps: SourceStep[];
};
type SourceReference = {
  source_id: string;
  chapters?: (number | string)[];
  title?: string;
  citation_de?: string;
  url?: string;
  source_type?: string;
};
type LessonReferences = {
  specialty_key: string;
  lesson_id: string;
  academic_references: SourceReference[];
  official_context_references: SourceReference[];
};
type PageReferences = LessonReferences & { step_position: number };
type AcademicSource = {
  id: string;
  title: string;
  url: string;
  type: string;
  public_eligible: boolean;
  authors_or_editors?: string;
  reference_edition?: number;
  reference_copyright_year?: number;
};
export type PlannedAsset = { digest: string; file?: string; svg?: string };
export type PlannedReference = {
  id: string;
  position: number;
  sourceId: string;
  title: string;
  citation: string;
  url: string;
  locator: string;
  kind: string;
  reviewNote: string;
  blockId: string | null;
};
export type PlannedLesson = {
  id: string;
  slug: string;
  sourceKey: string;
  sourceHash: string;
  title: string;
  position: number;
  chapterId: string;
  assets: string[];
  blocks: {
    id: string;
    position: number;
    stepPosition: number;
    kind: string;
    text: string;
  }[];
  questions: {
    id: string;
    position: number;
    stepPosition: number;
    kind: "SINGLE_CHOICE" | "LETTER_ORDER";
    prompt: string;
    content: string;
    explanation: string;
    explanationContent: string | null;
    letterBank: string | null;
    options: {
      id: string;
      position: number;
      text: string;
      content: string | null;
      isCorrect: boolean;
    }[];
  }[];
  references: PlannedReference[];
};
export type GermanPlan = {
  topics: {
    key: string;
    title: string;
    slug: string;
    chapters: {
      id: string;
      title: string;
      position: number;
      lessons: PlannedLesson[];
    }[];
  }[];
  assets: Map<string, PlannedAsset>;
  summary: {
    specialties: number;
    chapters: number;
    lessons: number;
    blocks: number;
    questions: number;
    letterQuestions: number;
    references: number;
    images: number;
  };
};
const svgTags = new Set([
  "svg",
  "g",
  "rect",
  "path",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "text",
  "tspan",
]);
const svgAttributes = new Set([
  "viewBox",
  "width",
  "height",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "d",
  "points",
  "fill",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "transform",
  "text-anchor",
  "font-size",
  "font-weight",
  "dominant-baseline",
  "opacity",
]);
const escapeXml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&apos;",
      })[character]!,
  );
export function serializeSvg(node: ContentNode, root = true): string {
  if (node.tag === "text" && node.text !== undefined && !node.children)
    return escapeXml(node.text);
  if (!svgTags.has(node.tag)) return "";
  const attributes = Object.fromEntries(
    Object.entries(node.attributes ?? {}).filter(
      ([key, value]) => svgAttributes.has(key) && !/url\s*\(|[<>]/i.test(value),
    ),
  );
  if (root) {
    const viewBox = (attributes.viewBox ?? "0 0 1000 600")
      .split(/[ ,]+/)
      .map(Number);
    attributes.width = String(
      Number.isFinite(viewBox[2]) && viewBox[2] > 0 ? viewBox[2] : 1000,
    );
    attributes.height = String(
      Number.isFinite(viewBox[3]) && viewBox[3] > 0 ? viewBox[3] : 600,
    );
    Object.assign(attributes, {
      xmlns: "http://www.w3.org/2000/svg",
      "font-family": "DejaVu Sans, sans-serif",
      color: "#272035",
    });
  }
  return `<${node.tag}${Object.entries(attributes)
    .map(([key, value]) => ` ${key}="${escapeXml(value)}"`)
    .join(
      "",
    )}>${node.text ? escapeXml(node.text) : ""}${(node.children ?? []).map((child) => serializeSvg(child, false)).join("")}</${node.tag}>`;
}
async function json<T>(path: string): Promise<T> {
  return JSON.parse(await readFile(path, "utf8")) as T;
}
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

/** Only canonical lessons are read. organized/ is a second index, not extra lessons. */
export async function planGermanImport(
  sourceDirectory: string,
): Promise<GermanPlan> {
  const root = await realpath(resolve(sourceDirectory));
  const translated = join(root, "deutsch traslate");
  const referenceRoot = join(root, "quelle", "dentora-quellen-v2");
  const lessonRefs = await json<LessonReferences[]>(
    join(referenceRoot, "lesson-references-v2.json"),
  );
  const pageRefs = await json<PageReferences[]>(
    join(referenceRoot, "page-references-v2.json"),
  );
  const academic = await json<{ sources: AcademicSource[] }>(
    join(referenceRoot, "academic-sources.json"),
  );
  const referenceIndex = new Map(
    lessonRefs.map((item) => [`${item.specialty_key}:${item.lesson_id}`, item]),
  );
  const pageIndex = new Map(
    pageRefs.map((item) => [
      `${item.specialty_key}:${item.lesson_id}:${item.step_position}`,
      item,
    ]),
  );
  const sources = new Map(
    academic.sources.map((source) => [source.id, source]),
  );
  const assets = new Map<string, PlannedAsset>();
  const assetDigests = new Map<string, string>();
  const topics: GermanPlan["topics"] = [];
  const summary = {
    specialties: 0,
    chapters: 0,
    lessons: 0,
    blocks: 0,
    questions: 0,
    letterQuestions: 0,
    references: 0,
    images: 0,
  };
  for (const topic of GERMAN_TOPICS) {
    const topicRoot = join(translated, `output-${topic}`);
    const specialties = (
      await readdir(topicRoot, { withFileTypes: true })
    ).filter(
      (entry) => entry.isDirectory() && entry.name.startsWith("specialty-"),
    );
    assert(
      specialties.length === 1,
      `${topic}: genau ein specialty-Verzeichnis erforderlich.`,
    );
    const specialtyRoot = await realpath(join(topicRoot, specialties[0].name));
    const lessonRoot = join(specialtyRoot, "lessons");
    const entries = (await readdir(lessonRoot, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
    const chapters = new Map<
      string,
      GermanPlan["topics"][number]["chapters"][number]
    >();
    let specialtyTitle = "";
    for (const entry of entries) {
      const file = join(lessonRoot, entry.name, "lesson.json");
      const raw = await readFile(file, "utf8");
      const lesson: SourceLesson = JSON.parse(raw);
      const label = `${topic}/${lesson.id}`;
      assert(
        String(lesson.id) === entry.name &&
          lesson.title &&
          lesson.specialtyName,
        `${label}: Metadaten fehlen.`,
      );
      assert(
        Number.isInteger(lesson.chapterPosition) &&
          lesson.chapterPosition > 0 &&
          Number.isInteger(lesson.lessonPosition) &&
          lesson.lessonPosition > 0,
        `${label}: ungültige Kapitel-/Lektionsposition.`,
      );
      assert(lesson.steps?.length, `${label}: Lernschritte fehlen.`);
      const sourceKey = `${lesson.specialtyKey}:${lesson.id}`;
      const references = referenceIndex.get(sourceKey);
      assert(references, `${label}: Quellenzuordnung fehlt.`);
      specialtyTitle = lesson.specialtyName;
      const chapterId = stableId(topic, "chapter", lesson.chapterId);
      let chapter = chapters.get(chapterId);
      if (!chapter) {
        chapter = {
          id: chapterId,
          title: lesson.chapterTitle,
          position: lesson.chapterPosition,
          lessons: [],
        };
        chapters.set(chapterId, chapter);
      }
      assert(
        chapter.position === lesson.chapterPosition &&
          !chapter.lessons.some(
            (other) => other.position === lesson.lessonPosition,
          ),
        `${label}: widersprüchliche Position.`,
      );
      const id = stableId(topic, "lesson", lesson.id);
      const planned: PlannedLesson = {
        id,
        slug: `de-${topic}-${lesson.id}`,
        sourceKey,
        sourceHash: hash(raw),
        title: lesson.title,
        position: lesson.lessonPosition,
        chapterId,
        assets: [],
        blocks: [],
        questions: [],
        references: [],
      };
      const usedAssets = new Set<string>();
      async function transform(
        nodes: ContentNode[],
        depth = 0,
      ): Promise<ContentNode[]> {
        assert(
          Array.isArray(nodes) && depth < 45,
          `${label}: ungültiger Inhaltsbaum.`,
        );
        const result: ContentNode[] = [];
        for (const node of nodes) {
          if (node.tag === "svg") {
            const svg = serializeSvg(node),
              digest = hash(svg);
            assets.set(digest, { digest, svg });
            usedAssets.add(digest);
            result.push({
              tag: "img",
              src: `asset:${digest}`,
              alt:
                contentText(node.children ?? []) || "Schematische Darstellung",
            });
          } else if (node.tag === "img") {
            assert(node.assetPath, `${label}: Bild ohne lokale Datei.`);
            const imageFile = await realpath(
              resolve(specialtyRoot, node.assetPath),
            );
            const within = relative(specialtyRoot, imageFile);
            assert(
              within && !within.startsWith("..") && !isAbsolute(within),
              `${label}: Bild liegt außerhalb des Fachgebiets.`,
            );
            let digest = assetDigests.get(imageFile);
            if (!digest) {
              digest = hash(await readFile(imageFile));
              assetDigests.set(imageFile, digest);
            }
            assets.set(digest, { digest, file: imageFile });
            usedAssets.add(digest);
            result.push({
              tag: "img",
              src: `asset:${digest}`,
              alt: node.alt ?? "Abbildung zur Lektion",
            });
          } else {
            // Drop capture-only paths/URLs, retain the ordered text tree.
            result.push({
              tag: node.tag,
              ...(node.text !== undefined ? { text: node.text } : {}),
              ...(node.attributes ? { attributes: node.attributes } : {}),
              ...(node.children
                ? { children: await transform(node.children, depth + 1) }
                : {}),
            });
          }
        }
        return result;
      }
      function addReferences(items: SourceReference[], blockId: string | null) {
        for (const reference of items) {
          const source = sources.get(reference.source_id);
          assert(
            source?.public_eligible,
            `${label}: unbekannte oder nicht freigegebene Quelle ${reference.source_id}.`,
          );
          const detail = [
            ...references!.academic_references,
            ...references!.official_context_references,
          ].find((item) => item.source_id === reference.source_id);
          const url = detail?.url ?? source.url;
          assert(
            safeContentUrl(url)?.startsWith("https://"),
            `${label}: Quellenlink ungültig.`,
          );
          if (
            planned.references.some(
              (item) => item.blockId === blockId && item.sourceId === source.id,
            )
          )
            continue;
          planned.references.push({
            id: stableId(id, blockId ?? "lesson", source.id),
            position: planned.references.length + 1,
            blockId,
            sourceId: source.id,
            title: source.title,
            citation:
              detail?.citation_de ??
              [
                source.authors_or_editors,
                source.title,
                source.reference_edition
                  ? `${source.reference_edition}. Auflage`
                  : "",
                source.reference_copyright_year,
              ]
                .filter(Boolean)
                .join(". "),
            url,
            locator: reference.chapters?.length
              ? `Kapitel ${reference.chapters.join(", ")}`
              : "",
            kind: detail?.source_type ?? source.type,
            reviewNote: NOTE,
          });
        }
      }
      const seenPositions = new Set<number>();
      for (const step of [...lesson.steps].sort(
        (a, b) => a.position - b.position,
      )) {
        assert(
          Number.isInteger(step.position) &&
            step.position > 0 &&
            !seenPositions.has(step.position),
          `${label}: doppelte oder ungültige Schrittposition.`,
        );
        seenPositions.add(step.position);
        if (step.kind === "theory") {
          const blockId = stableId(id, "block", step.position);
          planned.blocks.push({
            id: blockId,
            position: planned.blocks.length + 1,
            stepPosition: step.position,
            kind: "CONTENT_TREE",
            text: JSON.stringify(await transform(step.content)),
          });
          const page = pageIndex.get(`${sourceKey}:${step.position}`);
          assert(
            page,
            `${label}: Seitenquellen für Schritt ${step.position} fehlen.`,
          );
          addReferences(
            [...page.academic_references, ...page.official_context_references],
            blockId,
          );
        } else {
          assert(
            step.kind === "question" &&
              ["single-choice", "letter-order"].includes(step.questionType),
            `${label}: unbekannter Fragetyp.`,
          );
          assert(step.prompt?.trim(), `${label}: Fragetext fehlt.`);
          const answer = step.answer;
          const questionId = stableId(id, "question", step.id ?? step.position);
          const letter = step.questionType === "letter-order";
          assert(
            answer &&
              answer.status ===
                (letter ? "observed-text" : "observed-single-key"),
            `${label}: Antwortschlüssel nicht verifiziert.`,
          );
          let letterBank: string | null = null;
          let options: PlannedLesson["questions"][number]["options"];
          if (letter) {
            const word = answer.correctText;
            assert(
              typeof word === "string" && word.trim(),
              `${label}: Lösungswort fehlt.`,
            );
            const tiles = [...(step.jumble?.tiles ?? [])]
              .sort((a, b) => a.position - b.position)
              .map((tile) => tile.text);
            assert(
              validLetterBank(tiles, word),
              `${label}: Buchstaben passen nicht zur Lösung.`,
            );
            letterBank = JSON.stringify(tiles);
            options = [
              {
                id: stableId(questionId, "solution"),
                position: 1,
                text: word,
                content: null,
                isCorrect: true,
              },
            ];
          } else {
            assert(
              step.options?.length >= 2 &&
                answer.correctOptionTexts?.length === 1,
              `${label}: unvollständige Auswahlfrage.`,
            );
            const correctText = answer.correctOptionTexts[0]
              .normalize("NFC")
              .trim();
            options = [];
            for (const option of [...step.options].sort(
              (a, b) => a.position - b.position,
            ))
              options.push({
                id: stableId(questionId, "option", option.key),
                position: options.length + 1,
                text: option.text,
                content: option.content
                  ? JSON.stringify(await transform(option.content))
                  : null,
                isCorrect: option.text.normalize("NFC").trim() === correctText,
              });
            // Match verified translated content, never feedback array indexes or selected flags.
            assert(
              options.filter((option) => option.isCorrect).length === 1,
              `${label}: Antwortschlüssel ist mehrdeutig.`,
            );
          }
          const body = withoutAnswerOptions(
            await transform(step.content),
            options.map((option) => option.text),
          );
          planned.questions.push({
            id: questionId,
            position: planned.questions.length + 1,
            stepPosition: step.position,
            kind: letter ? "LETTER_ORDER" : "SINGLE_CHOICE",
            prompt: step.prompt,
            content: JSON.stringify(body),
            explanation: answer.explanation ?? "",
            explanationContent: answer.content?.length
              ? JSON.stringify(await transform(answer.content))
              : null,
            letterBank,
            options,
          });
        }
      }
      assert(planned.questions.length, `${label}: keine Fragen vorhanden.`);
      // Keep lesson-level links too when there are no theory pages, or a source is
      // assigned at lesson scope only. Do not claim exact-page verification.
      addReferences(
        [
          ...references.academic_references,
          ...references.official_context_references,
        ].filter(
          (reference) =>
            !planned.references.some(
              (item) => item.sourceId === reference.source_id,
            ),
        ),
        null,
      );
      assert(
        planned.references.length,
        `${label}: keine verlinkbare Literatur.`,
      );
      planned.assets = [...usedAssets];
      planned.sourceHash = hash(
        raw + JSON.stringify(planned.references) + planned.assets.join(":"),
      );
      chapter.lessons.push(planned);
      summary.lessons++;
      summary.blocks += planned.blocks.length;
      summary.questions += planned.questions.length;
      summary.references += planned.references.length;
      summary.letterQuestions += planned.questions.filter(
        (question) => question.kind === "LETTER_ORDER",
      ).length;
    }
    assert(entries.length && chapters.size, `${topic}: leeres Fachgebiet.`);
    const ordered = [...chapters.values()].sort(
      (a, b) => a.position - b.position,
    );
    assert(
      new Set(ordered.map((chapter) => chapter.position)).size ===
        ordered.length,
      `${topic}: doppelte Kapitelposition.`,
    );
    for (const chapter of ordered)
      chapter.lessons.sort((a, b) => a.position - b.position);
    topics.push({
      key: topic,
      slug: `german-${topic}`,
      title: specialtyTitle,
      chapters: ordered,
    });
    summary.chapters += chapters.size;
  }
  summary.specialties = topics.length;
  summary.images = assets.size;
  return { topics, assets, summary };
}

export function resolveAssetUrls(
  value: string | null,
  urls: Map<string, string>,
) {
  if (!value) return value;
  return value.replace(/asset:([a-f0-9]{64})/g, (_, digest: string) => {
    const url = urls.get(digest);
    assert(url, `Bild ${digest} wurde nicht hochgeladen.`);
    return url;
  });
}
