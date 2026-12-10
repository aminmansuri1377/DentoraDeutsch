# Administration guide

## Entering

Local test: `/panel`, password `1111`. Override with PANEL_PASSWORD. Panel sessions last 8 hours in an encrypted, HttpOnly, SameSite=Strict cookie. Failed sign-ins are rate-limited. AUTH_SECRET must be at least 32 characters; the dev launcher creates one for local testing.

Production: `ENABLE_DEMO_AUTH=false`; sign in normally through verified email, then assign ADMIN in a trusted DB session. EDITOR alone does not grant full CRUD administration.

## Building a course

1. Create a Fachgebiet (`Specialty`) with a unique slug and position.
2. Create a Kurs (`Course`) and select the specialty. Initially use Entwurf.
3. Create Kapitel (`Chapter`), select the course and set its order.
4. Create Lektionen (`Lesson`), select the chapter, set position/duration/access preview.
5. Add Lerninhalte (`LessonBlock`), selecting the lesson and ordering text blocks.
6. Add Fragen (`Question`) with prompt, explanation, hint and kind.
7. Add Antwortmöglichkeiten (`AnswerOption`), selecting the question and marking exactly one correct choice.
8. Publish the lesson once it has text and valid questions. Publish the parent course to expose it to learners.

The user-facing catalog reads the database directly via tRPC. No source-code change is needed for new content. Each chapter unlocks sequentially; separate chapter openings remain independent.

## Sichtbarkeit

`Specialty.isVisible` and `Lesson.isVisible` decide whether learners see content. They are separate from the editorial status and never change `Lesson.version`.

- The curriculum editor (`/panel/curriculum`) lists all Fachgebiete with a Sichtbar/Versteckt switch and shows a switch for every lesson of the selected chapter. Hidden items are dimmed, carry the badge "Versteckt", and stay editable.
- The dedicated Sichtbarkeit page (`/panel/sichtbarkeit`) lists every Fachgebiet in position order with server-computed counts (courses, chapters, lessons, visible and hidden lessons). It has a title search, a status filter (Alle, Sichtbar, Versteckt) and two confirmed bulk actions, "Alle anzeigen" and "Alle verstecken". Both pages invalidate the other view after a change.
- Hiding a Fachgebiet asks for confirmation and shows how many courses, chapters and lessons disappear. Nothing is deleted. The dialog is shared with the curriculum editor.
- Learner reads hide a specialty and all its lessons, and a hidden lesson, together with the related catalog, path, bookmark, highlight, review and certificate lists. Progress, attempts, highlights and certificates stay in the database and come back when the item is shown again.
- Visibility changes are written to AuditLog as `PANEL_SPECIALTY_HIDDEN`, `PANEL_SPECIALTY_SHOWN`, `PANEL_LESSON_HIDDEN` and `PANEL_LESSON_SHOWN`. The bulk action runs in one transaction and writes one entry per Fachgebiet.
- A hidden lesson is skipped by the learning path, so it never blocks the next lesson. A chapter with only hidden lessons is not shown.

## Searching the curriculum

The curriculum editor (`/panel/curriculum`) has its own search box. `panel.curriculumSearch` finds Fachgebiete, courses, chapters and lessons by title, and also by course/lesson slug or lesson id. It needs at least two characters and returns 50 hits at most. Results are flat, carry the breadcrumb, the type and the badges "Entwurf" and "Versteckt". Hidden and draft items are included on purpose. Clicking a result opens exactly that item in the editor and scrolls back to the selectors.

## Reusable schema-driven fields

Text, long text, number, boolean, enum, UTC date/time and foreign-key relation controls are generated from schema metadata. Create forms omit unset default fields; Prisma assigns defaults. Edit forms send only changed fields. Optional fields can be explicitly cleared. Primary keys cannot be changed. Authentication tokens are never exposed in table/details responses; a secret field can be replaced without reading its previous value.

Search and pagination run on the server (20 rows per page). Details show every scalar field; relational children are edited in their own table. Relation pickers support searching. Technical field names appear below German labels to help developers.

## Deletion and bookkeeping

Deletion is permanent. The dialog reports immediate dependents; recursive cascades can affect further records, so use backups. Foreign-key restrictions can reject a deletion. Every CRUD mutation records an AuditLog entry without logging field contents/secrets. AuditLog itself is manageable as requested; deleting it is not a tamper-proof audit design.

Changing Order.status is a database edit, not a Stripe refund. Changing one wallet/ledger row does not run all economic reconciliation rules. For live financial actions, use an audited business workflow and a payment provider. Do not infer that raw CRUD provides those external effects.

## Meldungen

Learners can report a problem on any lesson text step or question ("Problem melden"). Reports arrive under `/panel/meldungen`, and the sidebar shows the number of open reports.

- The list is filtered by status (Offen, In Prüfung, Erledigt, Abgelehnt), searchable by message, lesson title or reporter, newest first, 20 rows per page.
- The detail view shows the reporter, course/chapter/lesson, the reported text or question, the lesson version at report time versus the current version (flagged when the lesson changed since), the message and, if attached, a private screenshot.
- "Seite in der App öffnen" opens the exact learner step. "Im Panel bearbeiten" opens the schema-driven editor for that block or question. If the target was deleted, the button falls back to the lesson editor.
- Status changes and the internal note are stored together with an AuditLog entry. Screenshots are never public: the panel requests a five-minute signed URL from the private `report` bucket (see DEPLOYMENT.md).
- `ContentReport` stays available as a regular table under Lerninhalte for raw edits.

## After changing Prisma

Run `npm run db:generate`. It generates Prisma Client and the full DMMF-based panel registry. `npm run build` also regenerates both. A migration is still required for physical database changes. The registry does not accept arbitrary table names, raw SQL or nested relation writes from the browser.
