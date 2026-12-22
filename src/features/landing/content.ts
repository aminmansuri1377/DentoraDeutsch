/** Shared copy of the landing preview widgets. */

export const QUIZ = {
  title: "Welche Zellen bilden die äußerste Schicht der Pulpa?",
  statement: "Die Odontoblasten liegen im Pulpakern.",
  puzzle: "Wie heißt das Weichgewebe im Inneren des Zahns?",
  answer: "Odontoblasten. Sie liegen direkt am Dentin.",
} as const;

export const QUIZ_OPTIONS = [
  { key: "A", label: "Fibroblasten", correct: false },
  { key: "B", label: "Odontoblasten", correct: true },
  { key: "C", label: "Ameloblasten", correct: false },
] as const;

/** Single-choice answers inside the question-type demo (index 1 is correct). */
export const SINGLE_CHOICE_ANSWERS = [
  "Fibroblasten",
  "Odontoblasten",
  "Ameloblasten",
] as const;

export const TRUE_FALSE_ANSWERS = ["Richtig", "Falsch"] as const;

export const PUZZLE_WORD = "PULPA";
export const PUZZLE_LETTERS = ["L", "A", "P", "U", "P"] as const;

export const REVIEW_CARDS = [
  {
    question: QUIZ.title,
    answer: "Odontoblasten. Sie liegen direkt am Dentin.",
  },
  {
    question: QUIZ.statement,
    answer: "Falsch. Sie liegen in der äußersten Schicht, direkt am Dentin.",
  },
  { question: QUIZ.puzzle, answer: "Pulpa" },
] as const;

export const NAV_ITEMS = [
  { href: "#lernpfad", label: "Lernpfad" },
  { href: "#funktionen", label: "Funktionen" },
  { href: "#fachgebiete", label: "Fachgebiete" },
  { href: "#pro", label: "Pro" },
] as const;

export const SUBJECTS = [
  "Endodontologie",
  "Parodontologie",
  "Kieferorthopädie",
  "Kinderzahnheilkunde",
  "Implantatchirurgie",
  "Implantatprothetik",
  "Festsitzende Prothetik",
  "Totalprothetik",
  "Restaurative Zahnheilkunde",
  "Zahn-, Mund- und Kieferradiologie",
  "Lokalanästhesie",
  "Mund-, Kiefer- und Gesichtschirurgie",
  "Isolation und Kofferdam",
  "Rotierende Instrumente",
  "Zahnmedizinische Notfälle",
  "Klinische Kompetenzprüfung",
  "Dentcast",
] as const;
