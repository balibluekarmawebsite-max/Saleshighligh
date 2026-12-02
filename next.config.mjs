/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // A build id keyed to the deployed commit. Two builds of the SAME commit get
  // the SAME id, so a plain redeploy no longer invalidates every open tab's
  // cached chunks and server-action ids — which is what produced the
  // "Loading chunk failed" / "Failed to find Server Action" errors after a
  // deploy. deploy.sh exports SOURCE_COMMIT before `next build`; when it's unset
  // (local dev) Next falls back to its own random id.
  generateBuildId: async () => {
    const sha = process.env.SOURCE_COMMIT;
    if (!sha) return null;
    // A hex commit sha contains the substring "ad" roughly 1 build in 7; some
    // ad-blockers filter "ad" in the /_next/static/<buildId>/ asset path, which
    // would 404 those chunks. Strip it while staying deterministic per commit.
    return `bk${sha}`.replace(/ad/gi, "a1");
  },
  // react-simple-maps (and its d3 deps) ship ESM; transpile for the bundler.
  transpilePackages: ["react-simple-maps", "d3-geo", "d3-array", "d3-scale"],
  // SheetJS (xlsx) is CommonJS; keep it external to avoid bundling issues in server components.
  experimental: {
    // Keep heavy/native server-only deps external so the bundler doesn't try to
    // trace them into route bundles (xlsx=CJS, playwright=native, pptxgenjs/docx=large).
    serverComponentsExternalPackages: [
      "xlsx",
      "exceljs",
      "playwright",
      "pptxgenjs",
      "docx",
    ],
    // Monthly workbooks can be a few hundred KB; allow generous upload bodies.
    serverActions: { bodySizeLimit: "10mb" },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
