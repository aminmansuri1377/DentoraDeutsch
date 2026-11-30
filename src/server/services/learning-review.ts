import "server-only";

/** Temporary content-review period: enabled by default for signed-in learners.
 * Set LEARNING_REVIEW_MODE=false to restore normal course/sequence/quota gates.
 * Read on the server so the catalog and mutations use the same policy.
 */
export function learningReviewEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return env.LEARNING_REVIEW_MODE !== "false";
}
