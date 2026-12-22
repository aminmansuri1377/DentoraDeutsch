"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { REVIEW_CARDS } from "./content";

type ReviewState = {
  index: number;
  /** True when the card was opened because an answer was wrong. */
  missed: boolean;
  open: boolean;
  /** Increments on every change so the card can replay its animation. */
  sequence: number;
  show: (index: number, missed: boolean) => void;
  next: () => void;
  toggle: () => void;
};

const ReviewContext = createContext<ReviewState | null>(null);

/** Shared state of the "Wiederholung" card. The hero quiz and the type demo feed it. */
export function ReviewProvider({ children }: { children: ReactNode }) {
  const [index, setIndex] = useState(0);
  const [missed, setMissed] = useState(false);
  const [open, setOpen] = useState(false);
  const [sequence, setSequence] = useState(0);

  const show = useCallback((nextIndex: number, nextMissed: boolean) => {
    setIndex(nextIndex);
    setMissed(nextMissed);
    setOpen(false);
    setSequence((value) => value + 1);
  }, []);

  const next = useCallback(() => {
    setIndex((value) => (value + 1) % REVIEW_CARDS.length);
    setMissed(false);
    setOpen(false);
    setSequence((value) => value + 1);
  }, []);

  const toggle = useCallback(() => setOpen((value) => !value), []);

  const value = useMemo(
    () => ({ index, missed, open, sequence, show, next, toggle }),
    [index, missed, open, sequence, show, next, toggle],
  );

  return (
    <ReviewContext.Provider value={value}>{children}</ReviewContext.Provider>
  );
}

export function useReview(): ReviewState {
  const value = useContext(ReviewContext);
  if (!value) throw new Error("useReview must be used inside ReviewProvider");
  return value;
}
