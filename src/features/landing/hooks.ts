"use client";

import { useEffect, useState, type RefObject } from "react";

/** Tracks a CSS media query on the client. */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const list = window.matchMedia(query);
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, [query]);
  return matches;
}

/** True below the desktop breakpoint (960px), where carousels and tabs collapse. */
export function useCompactLayout(): boolean {
  return useMediaQuery("(max-width: 960px)");
}

/** True while the browser tab is in the background. */
export function useDocumentVisible(): boolean {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const update = () => setVisible(!document.hidden);
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  return visible;
}

/** Replays a CSS enter animation by toggling the shared `just-shown` class. */
export function replay(element: Element | null) {
  if (!element) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  element.classList.remove("just-shown");
  requestAnimationFrame(() =>
    requestAnimationFrame(() => element.classList.add("just-shown")),
  );
}

/** Adds the reveal and visibility classes when sections enter the viewport. */
export function useLandingReveal(rootRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !("IntersectionObserver" in window)) return;

    const reveal = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("in");
          reveal.unobserve(entry.target);
        });
      },
      { threshold: 0.01, rootMargin: "0px 0px 32px" },
    );
    root
      .querySelectorAll(".block .rv, .sh, .path-grid")
      .forEach((element) => reveal.observe(element));

    const visibility = new IntersectionObserver((entries) => {
      entries.forEach((entry) =>
        entry.target.classList.toggle("visible", entry.isIntersecting),
      );
    });
    root
      .querySelectorAll(".stage, .marquee")
      .forEach((element) => visibility.observe(element));

    return () => {
      reveal.disconnect();
      visibility.disconnect();
    };
  }, [rootRef]);
}

/** Arrow, Home and End keys move through a group of tabs or options. */
export function rovingKeyTarget(
  event: React.KeyboardEvent,
  current: number,
  length: number,
): number | null {
  const keys: Record<string, number> = {
    ArrowLeft: -1,
    ArrowUp: -1,
    ArrowRight: 1,
    ArrowDown: 1,
  };
  if (event.key === "Home") return 0;
  if (event.key === "End") return length - 1;
  if (event.key in keys) return (current + keys[event.key] + length) % length;
  return null;
}
