import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { caveat, fredoka, nunitoSans } from "@/features/landing/fonts";
import { LandingPage } from "@/features/landing/landing-page";
import { auth } from "@/server/auth";
import "@/features/landing/landing.css";

export const metadata: Metadata = {
  title: "Zahn Uni · Zahnmedizin. Jeden Tag ein Stück besser.",
  description:
    "Lerne Zahnmedizin mit kurzen Lektionen, echten Prüfungsfragen und einem geführten Lernpfad durch 17 Fachgebiete.",
};

export default async function Page() {
  // Signed-in learners go straight to their learning path.
  const session = await auth();
  if (session?.user) redirect("/lernen");

  return (
    <div
      className={`${fredoka.variable} ${nunitoSans.variable} ${caveat.variable}`}
    >
      <LandingPage />
    </div>
  );
}
