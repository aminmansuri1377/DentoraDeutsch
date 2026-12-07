import { expect, it } from "vitest";
import LigaPage from "../src/app/(app)/liga/page";

async function redirectDigest(
  search: Record<string, string | string[] | undefined>,
) {
  try {
    await LigaPage({ searchParams: Promise.resolve(search) });
  } catch (error) {
    return String((error as { digest?: string }).digest);
  }
  throw new Error("/liga did not redirect");
}

it("redirects /liga permanently to the Rangliste tab", async () => {
  const digest = await redirectDigest({});
  expect(digest).toContain("/ziele?tab=rangliste");
  expect(digest).toContain("308");
});

it("keeps other query parameters when redirecting /liga", async () => {
  expect(await redirectDigest({ utm_source: "mail" })).toContain(
    "/ziele?tab=rangliste&utm_source=mail",
  );
});
