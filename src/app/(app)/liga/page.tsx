import { permanentRedirect } from "next/navigation";
import { leaderboardRedirectTarget } from "@/features/gamification/goals-tabs";

/** The leaderboard moved into the Rangliste tab of `/ziele`. */
export default async function LigaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  permanentRedirect(leaderboardRedirectTarget(await searchParams));
}
