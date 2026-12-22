import { FeatureDeck } from "./feature-deck";
import { QuestionTypesDemo } from "./question-types-demo";
import { ReviewCard } from "./review-card";

const RULES = [
  { value: "20 XP", label: "pro abgeschlossener Lektion" },
  { value: "+5 XP", label: "für jede richtige Antwort" },
  { value: "4", label: "kostenlose Lektionen pro Tag" },
  { value: "4 h", label: "bis ein Herz nachwächst" },
];

/** "Funktionen" bento grid with the interactive learning previews. */
export function FeaturesSection() {
  return (
    <section className="block" id="funktionen" style={{ paddingTop: 0 }}>
      <div className="wrap">
        <div className="sh center">
          <span className="eyebrow">
            <i />
            FUNKTIONEN
          </span>
          <h2>Alles, was Lernen leichter macht.</h2>
        </div>

        <div className="bento">
          <QuestionTypesDemo />
          <ReviewCard />
          <FeatureDeck />
        </div>

        <div className="rules rv" aria-label="Spielregeln">
          {RULES.map((rule) => (
            <div key={rule.label}>
              <strong>{rule.value}</strong>
              <span>{rule.label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
