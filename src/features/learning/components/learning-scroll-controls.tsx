"use client";

import { useEffect, useRef, useState } from "react";
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import { ArrowUp } from "lucide-react";
import styles from "./learning-scroll-controls.module.css";

type ScrollMetrics = {
  position: number;
  maximum: number;
  viewport: number;
};

const emptyMetrics: ScrollMetrics = { position: 0, maximum: 0, viewport: 0 };

/** A draggable page scrollbar for long learning paths and a return-to-top button. */
export function LearningScrollControls({
  showRail,
  courseId,
}: {
  showRail: boolean;
  courseId?: string;
}) {
  const [metrics, setMetrics] = useState<ScrollMetrics>(emptyMetrics);
  const dragging = useRef(false);

  useEffect(() => {
    const sync = () => {
      const scroller = document.scrollingElement ?? document.documentElement;
      const maximum = Math.max(0, scroller.scrollHeight - window.innerHeight);
      const position = Math.max(0, Math.min(maximum, window.scrollY));
      const viewport = window.innerHeight;
      setMetrics((previous) =>
        previous.maximum === maximum &&
        previous.position === position &&
        previous.viewport === viewport
          ? previous
          : { maximum, position, viewport },
      );
    };

    sync();
    window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    const resizeObserver =
      typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(sync);
    if (resizeObserver) {
      resizeObserver.observe(document.documentElement);
      resizeObserver.observe(document.body);
    }
    return () => {
      window.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
      resizeObserver?.disconnect();
    };
  }, [courseId, showRail]);

  const percentage = metrics.maximum
    ? (metrics.position / metrics.maximum) * 100
    : 0;
  const thumbHeight = Math.max(
    12,
    Math.min(44, (metrics.viewport / (metrics.maximum + metrics.viewport || 1)) * 100),
  );

  function scrollFromPointer(event: ReactPointerEvent<HTMLDivElement>) {
    if (!metrics.maximum) return;
    const rail = event.currentTarget.getBoundingClientRect();
    const thumbPixels = (rail.height * thumbHeight) / 100;
    const movable = Math.max(1, rail.height - thumbPixels);
    const fraction = Math.max(
      0,
      Math.min(1, (event.clientY - rail.top - thumbPixels / 2) / movable),
    );
    window.scrollTo({ top: fraction * metrics.maximum, behavior: "auto" });
  }

  function scrollFromKeyboard(event: ReactKeyboardEvent<HTMLDivElement>) {
    const page = metrics.viewport * 0.8;
    const line = Math.max(90, metrics.viewport * 0.2);
    let target: number;
    switch (event.key) {
      case "ArrowUp": target = metrics.position - line; break;
      case "ArrowDown": target = metrics.position + line; break;
      case "PageUp": target = metrics.position - page; break;
      case "PageDown": target = metrics.position + page; break;
      case "Home": target = 0; break;
      case "End": target = metrics.maximum; break;
      default: return;
    }
    event.preventDefault();
    window.scrollTo({
      top: Math.max(0, Math.min(metrics.maximum, target)),
      behavior: "auto",
    });
  }

  function goToTop() {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduced ? "instant" : "smooth" });
  }

  return (
    <>
      {showRail && metrics.maximum > 100 && metrics.position >= metrics.viewport && (
        <div
          className={styles.rail}
          role="scrollbar"
          aria-label="Lernpfad scrollen"
          aria-controls="main"
          aria-orientation="vertical"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(percentage)}
          aria-valuetext={`${Math.round(percentage)} Prozent der Seite`}
          tabIndex={0}
          onKeyDown={scrollFromKeyboard}
          onPointerDown={(event) => {
            if (event.pointerType === "mouse" && event.button !== 0) return;
            dragging.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
            scrollFromPointer(event);
          }}
          onPointerMove={(event) => {
            if (dragging.current) scrollFromPointer(event);
          }}
          onPointerUp={() => { dragging.current = false; }}
          onPointerCancel={() => { dragging.current = false; }}
        >
          <span className={styles.track} aria-hidden="true">
            <span
              className={styles.thumb}
              style={{
                height: `${thumbHeight}%`,
                top: `${(percentage / 100) * (100 - thumbHeight)}%`,
              }}
            />
          </span>
        </div>
      )}
      {metrics.position > 350 && (
        <button
          type="button"
          className={styles.backToTop}
          aria-label="Zurück zum Seitenanfang"
          onClick={goToTop}
        >
          <ArrowUp size={18} aria-hidden="true" />
          <span>Nach oben</span>
        </button>
      )}
    </>
  );
}
