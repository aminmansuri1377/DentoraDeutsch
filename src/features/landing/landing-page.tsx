"use client";

import { useRef } from "react";
import { FeaturesSection } from "./components/features-section";
import { FinalCta } from "./components/final-cta";
import { Hero } from "./components/hero";
import { LandingFooter } from "./components/landing-footer";
import { LandingHeader } from "./components/landing-header";
import { LandingSprite } from "./components/sprite";
import { LearningPath } from "./components/learning-path";
import { PlansSection } from "./components/plans-section";
import { SubjectMarquee } from "./components/subject-marquee";
import { useLandingReveal } from "./hooks";
import { ReviewProvider } from "./review";

/** Public landing page: hero, learning path, features, plans and footer. */
export function LandingPage() {
  const rootRef = useRef<HTMLDivElement>(null);
  useLandingReveal(rootRef);

  return (
    <div id="top" ref={rootRef} className="landing-root enhanced">
      <LandingSprite />
      <ReviewProvider>
        <LandingHeader />
        <main>
          <Hero />
          <SubjectMarquee />
          <LearningPath />
          <FeaturesSection />
          <PlansSection />
          <FinalCta />
        </main>
        <LandingFooter />
      </ReviewProvider>
    </div>
  );
}
