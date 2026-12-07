export const GOALS_TABS = [
  ["ziele", "Ziele"],
  ["rangliste", "Rangliste"],
] as const;

export type GoalsTab = (typeof GOALS_TABS)[number][0];

/** Unknown or missing values fall back to the goals tab. */
export function goalsTab(
  value: string | string[] | null | undefined,
): GoalsTab {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === "rangliste" ? "rangliste" : "ziele";
}

export function goalsHref(tab: GoalsTab) {
  return tab === "ziele" ? "/ziele" : `/ziele?tab=${tab}`;
}

/** Legacy `/liga` links keep their other query parameters on the way to the tab. */
export function leaderboardRedirectTarget(
  search: Record<string, string | string[] | undefined>,
) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) {
    if (key === "tab") continue;
    for (const item of Array.isArray(value) ? value : [value])
      if (item !== undefined) params.append(key, item);
  }
  const query = params.toString();
  return query ? `${goalsHref("rangliste")}&${query}` : goalsHref("rangliste");
}
