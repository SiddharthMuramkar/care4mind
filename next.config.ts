import type { NextConfig } from 'next'

import { proposalsPageOn, readFeatures } from './src/config/read-features'
import { redirects } from './src/config/redirects'
import { siteConfig } from './src/config/site'

const securityHeaders = [
  // A browser treats a file only as the type it was served with.
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // Another site learns which site a reader came from, never which page.
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // No site can frame these pages to trick a reader into clicking something.
  { key: 'X-Frame-Options', value: 'DENY' },
  // Browsers keep coming back over HTTPS for two years across subdomains.
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  // No page asks for a camera, microphone or location.
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
]

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    agentUpgrade: 'security',
  },
  // Next generates typedRoutes without trailing slashes despite trailingSlash, so it cannot check slashed paths.
  // Every redirect source joins the Route union, which tsc is unable to reduce any more: some Route
  // ternaries and spread literals fail with TS2590, and those are written another way.
  typedRoutes: true,
  // Every address ends with a slash, as the current site's do; the bare one redirects to it.
  trailingSlash: true,
  // Share cards read their fonts and pictures from disk at render time, which the file tracer cannot see.
  outputFileTracingIncludes: {
    '/**/opengraph-image*': ['./src/fonts/**/*.woff', './art/cards/**'],
  },
  // PDF export fetches the self-hosted Playfair WOFF fonts as static assets.
  turbopack: {
    rules: {
      '*.woff': {
        type: 'asset',
      },
    },
  },
  images: {
    formats: ['image/avif', 'image/webp'],
    // Files under /art/ never change in place, so a long cache is safe. Next.js 16's default is 4 hours.
    minimumCacheTTL: 2_678_400, // 31 days
    // The widths the pictures use, so each is transformed at only a few sizes. 520 serves the phone hero Medallion at 2×/1.75×; 720 is served by the 750 device size.
    imageSizes: [
      40, 64, 72, 80, 112, 120, 128, 144, 160, 168, 200, 224, 240, 320, 336, 360, 400, 480, 520,
    ],
  },
  async headers() {
    const secure = { source: '/:path*', headers: securityHeaders }
    if (siteConfig.indexable) return [secure]
    return [
      secure,
      {
        source: '/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
    ]
  },
  // Switched-off features: their pages and API routes reach an address that doesn't exist. A
  // route's own 404 can't cover OPTIONS or PUT, which Next.js answers itself, and a page's
  // notFound() leaves a statically rendered 404 with an empty body for a reader without
  // JavaScript. Only this gives the real 404 page, for every method. Each page's flight files
  // go too: Vercel serves those from the build, and they hold the page's body.
  async rewrites() {
    const flags = readFeatures(process.env)
    const nowhere = '/api/feature-is-off/'
    const pageFiles = (page: string) => [page, `${page}.rsc`, `${page}.segments/:path*`]
    const disabled = [
      ...(flags.login ? [] : ['/auth/:path*', '/api/auth/:path*', ...pageFiles('/privacy')]),
      ...(proposalsPageOn(flags) ? [] : pageFiles('/proposals')),
      ...(flags.startHere ? [] : pageFiles('/start')),
      ...(flags.conceptMap ? [] : pageFiles('/concepts/map')),
    ]
    if (disabled.length === 0) return []
    return {
      beforeFiles: disabled.map((source) => ({ source, destination: nowhere })),
      afterFiles: [],
      fallback: [],
    }
  },
  // The one redirect table, each a 301 rather than Next.js's default 308.
  async redirects() {
    return redirects.map((redirect) => ({ ...redirect, statusCode: 301 as const }))
  },
}

export default nextConfig
