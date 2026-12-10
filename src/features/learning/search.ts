export const SEARCH_MIN_LENGTH = 2;

/** Reads `?q=` from a query string; unknown or repeated values are reduced. */
export function searchTerm(value: string | string[] | null | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  return (raw ?? "").trim();
}

export function searchActive(term: string) {
  return term.trim().length >= SEARCH_MIN_LENGTH;
}

/** `/lernen` without a usable term, otherwise `/lernen?q=<term>`. */
export function searchHref(term: string) {
  const trimmed = term.trim();
  return searchActive(trimmed)
    ? `/lernen?q=${encodeURIComponent(trimmed)}`
    : "/lernen";
}
