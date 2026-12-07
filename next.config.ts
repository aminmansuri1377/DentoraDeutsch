import type { NextConfig } from "next";

function contentSecurityPolicy(frameAncestors: "'none'" | "'self'") {
  return (
    "default-src 'self'; script-src 'self' 'unsafe-inline'" +
    (process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "") +
    "; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self'; connect-src 'self'; frame-ancestors " +
    frameAncestors +
    "; base-uri 'self'; form-action 'self'"
  );
}

type RemotePatterns = NonNullable<NextConfig["images"]>["remotePatterns"];

/** Signed links of the private report bucket, served through next/image. */
function reportStoragePatterns(): RemotePatterns {
  const raw = process.env.SUPABASE_URL;
  if (!raw) return [];
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password) return [];
    return [
      {
        protocol: "https",
        hostname: url.hostname,
        pathname: "/storage/v1/object/sign/**",
      },
    ];
  } catch {
    return [];
  }
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: { remotePatterns: reportStoragePatterns() },
  serverExternalPackages: ["@electric-sql/pglite", "pglite-prisma-adapter"],
  outputFileTracingExcludes: {
    "/*": [
      "./prisma/**/*.ts",
      "./tests/**/*",
      "./public/lessons/**/*",
      "./dentora-data*/**/*",
      "./deutsch traslate/**/*",
    ],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Content-Security-Policy",
            value: contentSecurityPolicy("'none'"),
          },
        ],
      },
      {
        // The walking mascot is sandboxed and can only be embedded by Dentora.
        source: "/loaders/walking.html",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          {
            key: "Content-Security-Policy",
            value: contentSecurityPolicy("'self'"),
          },
        ],
      },
      {
        source: "/loaders/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=3600, stale-while-revalidate=86400",
          },
        ],
      },
    ];
  },
};
export default nextConfig;
