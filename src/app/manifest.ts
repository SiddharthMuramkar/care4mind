import type { MetadataRoute } from 'next'

import { siteConfig } from '@/config/site'
import { home } from '@/content'

/**
 * The web manifest: the name and icons a phone shows for the site on its home screen, which then
 * opens it in the browser. Its colours are --color-chrome-ground and --color-ground, written out
 * because a manifest can't read the stylesheet; the icons test keeps them equal.
 */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  return {
    name: siteConfig.name,
    short_name: siteConfig.name,
    description: (await home.get()).tagline,
    start_url: '/',
    display: 'browser',
    theme_color: '#1b4d2a',
    background_color: '#eef7e6',
    icons: [
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
      { src: '/apple-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  }
}
