import path from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Lock workspace to this app when a parent directory has its own lockfile (avoids wrong root + hydration mismatches).
  turbopack: {
    root: __dirname,
  },
  // Playwright builds+starts a real production server for e2e (see
  // playwright.config.ts) so it can run alongside a `bun run dev` instance
  // without fighting over `.next/dev/lock` — this redirects that build to
  // its own output directory. Unset for every normal dev/build invocation.
  distDir: process.env.PLAYWRIGHT_DIST_DIR || ".next",
  // Webpack dev / output tracing uses this when multiple lockfiles exist (e.g. ~/package-lock.json + ./bun.lock).
  outputFileTracingRoot: __dirname,
  outputFileTracingIncludes: {
    "/api/taag-fonts/*": ["./node_modules/figlet/fonts/*.flf"],
    "/api/thedraw": ["./node_modules/tdfonts/fonts/*.tdf"],
  },
  // Hide X-Powered-By header for security
  poweredByHeader: false,
  // Enable React strict mode for catching bugs early
  reactStrictMode: true,
  // TypeScript errors must be fixed — never ship with ignoreBuildErrors
  typescript: {
    ignoreBuildErrors: false,
  },
  // Use Next.js image optimization (vercel/cloudflare) in production
  images: {
    formats: ["image/avif", "image/webp"],
    // Cap the srcset ladder at 1920: the default adds 2048/3840, which a
    // `sizes`-less or full-bleed <Image> resolves to on retina phones/desktops
    // (a 3840w photo was 40KB+ on the first mobile Lighthouse run).
    deviceSizes: [360, 414, 640, 750, 828, 1080, 1200, 1920],
    minimumCacheTTL: 86400,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
    ],
  },
  devIndicators: false,
  // Dev watcher: also ignore non-source files written into the repo while the
  // dev server runs (.omc tooling state, stray tsconfig.tsbuildinfo). Without
  // this, each write triggers a Fast Refresh rebuild → the whole app re-renders
  // in a loop and animated sections (project marquee) flicker constantly.
  // Extends Next's default ignore regex (node_modules, .git, .next).
  webpack: (config, { dev }) => {
    if (dev) {
      config.watchOptions = {
        ...config.watchOptions,
        ignored:
          /^((?:[^/]*(?:\/|$))*)(\.(git|next|omc)|node_modules|tsconfig\.tsbuildinfo)(\/((?:[^/]*(?:\/|$))*)(?:$|\/))?/,
      }
    }
    return config
  },
  // LAN / alternate host dev (Next 16+); silences cross-origin _next warnings on local network.
  allowedDevOrigins: [
    "http://192.168.1.200:3000",
    "http://192.168.1.200:3002",
    "http://127.0.0.1:3000",
    "http://127.0.0.1:3002",
  ],
  // Aggressive chunking — puts Three.js / heavy libs in their own chunk
  experimental: {
    optimizePackageImports: [
      "lucide-react",
      "react-icons",
      "framer-motion",
      "@radix-ui/react-accordion",
      "@radix-ui/react-dialog",
      "@radix-ui/react-dropdown-menu",
      "@radix-ui/react-tooltip",
      "@radix-ui/react-popover",
      "@radix-ui/react-tabs",
      "recharts",
    ],
  },
  // Cache static assets aggressively & add security/SEO headers
  headers: async () => [
    {
      source: "/:all*(svg|jpg|jpeg|gif|png|webp|avif|ico|woff2|woff|ttf)",
      headers: [
        { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
      ],
    },
    {
      // Cache JS/CSS chunks immutably (they have content hashes)
      source: "/_next/static/:path*",
      headers: [
        { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
      ],
    },
    {
      // RSS feed — cache for 1 hour, serve stale while revalidating
      source: "/feed.xml",
      headers: [
        { key: "Cache-Control", value: "public, s-maxage=3600, stale-while-revalidate=600" },
        { key: "Content-Type", value: "application/rss+xml; charset=utf-8" },
      ],
    },
    {
      // Sitemap — cache for 1 hour
      source: "/sitemap.xml",
      headers: [
        { key: "Cache-Control", value: "public, s-maxage=3600, stale-while-revalidate=600" },
      ],
    },
    {
      // Security & performance headers for all routes
      source: "/(.*)",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-XSS-Protection", value: "1; mode=block" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        {
          key: "Strict-Transport-Security",
          value: "max-age=63072000; includeSubDomains; preload",
        },
        {
          key: "Cross-Origin-Opener-Policy",
          value: "same-origin",
        },
        // X-DNS-Prefetch-Control — enables DNS prefetching for performance
        { key: "X-DNS-Prefetch-Control", value: "on" },
      ],
    },
  ],
}

export default nextConfig
