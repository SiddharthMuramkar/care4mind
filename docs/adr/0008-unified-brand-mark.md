---
status: superseded
superseded-by: 0009-official-ringed-emblem
---

# Unified Brain-Lotus brand mark

Care4Mind previously carried two mismatched small-format marks and a disconnected header lockup. Browser tabs showed the 3-petal `Fleuron` lotus (`icon.svg`), while WorkOS AuthKit displayed a circular folk seal, breaking cross-domain recognition during login and callback. In `SiteHeader`, `emblem-ring` stood 40 px beside `Care (4) Mind`, where the pale folk seal lacked contrast against the paddy canopy chrome (`#1b4d2a`) and read separately from the ringed `4`.

## Decision

- **Adopt `emblem-brand` across every active UI surface.** An ElevenLabs-crafted high-contrast geometric Brain-Lotus mark (`gpt-image-2.6-sunburst`, `emblem-brand.png`, registered as `EMBLEM_BRAND` in `src/art/emblem.ts` and `src/art/registry.ts` with `approved: true`, bringing shipped `ART` records to `38`: `22` kept + `16` generated) replaces `emblem-ring` and `emblem-mark` in the header (`size={44}`, `eager`, `next.config.ts` `imageSizes` `44`/`88`), colophon footer (`size={72}`), homepage *Who’s behind this* (`size={120}`), error boundaries (`size={96}`), 404 interim (`sectionArt.notFound.interim`), and share cards (`src/lib/share-card.tsx`).
- **Integrate the mark around the live inline `4` in the header.** `<Logo integrated />` (`src/components/Logo/Logo.tsx`) places `emblem-brand` directly between `Care` and `Mind`, cradling the live text `"4"` inside a deep-canopy (`--color-chrome-deep`) marigold (`--color-accent`) core medallion (`Care [Brain-4] Mind`). Keeping `"4"` inline preserves `"Care4Mind"` as one unbroken text node inside `aria-label="Care4Mind home"`.
- **Distill a matching token-only vector mark for tabs, home screens, and AuthKit.** The retired `icon.svg` drew the exact symmetrical Brain-Lotus silhouette in 9 `<path>` elements (2 compound hemispheres, 5 lotus petals, 2 calyx leaves) on a transparent ground, switching light and dark `prefers-color-scheme` fills exclusively from `--color-*` tokens (`--color-chrome-lotus`, `--color-chrome-accent`, `--color-chrome-link`, and `--color-paddy-sun` on dark). `scripts/icons.mjs` redrew `src/app/apple-icon.png` from it, and the same mark was deployed to WorkOS AuthKit (Staging and Production).
- **Retain all 22 legacy `care4mind` originals untouched.** Every original file under `public/art/` — including `emblem-ring.png` and `emblem-mark.png` — stays unchanged in place so FR-07 media redirects (`src/config/old-media-art.ts`), `/credits/`, and `/credits/sources/` remain intact per ADR-0005.

## Considered options

- **Keep the `Fleuron` tab icon and standalone `emblem-ring` header lockup.** Rejected because tabs and AuthKit remained visually split and the low-contrast ring seal still receded on paddy canopy chrome.
- **Overwrite `emblem-ring.png` or `emblem-mark.png` in place.** Rejected per ADR-0005: files under `public/art/` never change in place, legacy WordPress redirects point to the client's original files, and the 31-day image cache depends on immutable URLs.

## Consequences

- Browser tabs, iOS home screens, Open Graph share cards, and WorkOS AuthKit sign-in screens share one unmistakable Brain-Lotus silhouette.
- WCAG 2.5.3 single-word `"Care4Mind"` accessibility, WCAG 2.2 AA contrast (including `--color-chrome-lotus` verified in `src/styles/contrast.ts`), the single homepage hero preload budget, and `forced-colors: active` fallbacks are all preserved.
- Zero legacy redirect churn: all `22` kept `care4mind` records stay untouched alongside `16` approved generated assets (`38` shipped total).
