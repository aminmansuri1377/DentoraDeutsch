import { panelRouter } from "./panel";
import { previewRouter } from "./preview";
import { router } from "../trpc";
import { learningRouter } from "./learning";
import { profileRouter } from "./profile";
import { socialRouter } from "./social";
import { gameRouter } from "./game";
import { supportRouter } from "./support";
import { shopRouter } from "./shop";
import { adminRouter } from "./admin";
import { reportRouter } from "./report";
export const appRouter = router({
  preview: previewRouter,
  panel: panelRouter,
  learning: learningRouter,
  profile: profileRouter,
  social: socialRouter,
  game: gameRouter,
  support: supportRouter,
  shop: shopRouter,
  admin: adminRouter,
  report: reportRouter,
});
export type AppRouter = typeof appRouter;
