"use client";

import { useEffect, useState } from "react";

const ENDINGS = ["ty", "versity", "verse"] as const;

/** Wordmark whose ending cycles: Zahn Unity / Univers(ity) / Universe. */
export function Wordmark() {
  const [ending, setEnding] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(
      () => setEnding((value) => (value + 1) % ENDINGS.length),
      1500,
    );
    return () => window.clearInterval(timer);
  }, []);

  return (
    <a href="#top" className="wordmark" aria-label="Zahn Uni Startseite">
      <span className="name" aria-hidden="true">
        Zahn Uni
      </span>
      <span className="suffix" aria-hidden="true">
        {ENDINGS[ending]}
      </span>
    </a>
  );
}
