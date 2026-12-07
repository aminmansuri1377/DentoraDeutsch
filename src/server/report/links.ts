/** Paths are built on the server so no client string is trusted or stored. */
export function learnerLessonPath(
  lessonId: string,
  stepPosition?: number | null,
) {
  const base = `/lektion/${encodeURIComponent(lessonId)}`;
  return Number.isInteger(stepPosition) && (stepPosition as number) > 0
    ? `${base}?schritt=${stepPosition}`
    : base;
}

export function appOrigin(env: Record<string, string | undefined> = process.env) {
  for (const value of [env.APP_URL, env.AUTH_URL]) {
    if (!value) continue;
    try {
      const url = new URL(value);
      if (
        ["https:", "http:"].includes(url.protocol) &&
        !url.username &&
        !url.password
      )
        return url.origin;
    } catch {
      /* Ignore malformed values and try the next one. */
    }
  }
  return "";
}

export function absoluteAppUrl(
  path: string,
  env: Record<string, string | undefined> = process.env,
) {
  const origin = appOrigin(env);
  return origin && path.startsWith("/") ? `${origin}${path}` : path;
}

/** The generic panel opens its editor for an encrypted record key. */
export function panelRecordPath(model: string, key: string) {
  return `/panel/${encodeURIComponent(model)}?key=${encodeURIComponent(key)}`;
}
