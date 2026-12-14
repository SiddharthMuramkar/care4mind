---
status: accepted
---

# Official ringed lotus-brain emblem everywhere

The client's official Care4Mind logo — the ringed lotus-brain emblem (`emblem-ring`, preserved verbatim from `art/masters/emblem/emblem-ring.png`, WordPress attachment `#604`) — is the permanent brand mark of the product and website. ADR-0008 introduced an AI-generated geometric Brain-Lotus substitute (`emblem-brand` + synthetic `icon.svg`) and an integrated header lockup; both are retired so every surface displays the real logo without alteration.

## Decision

- **Standardize `emblem-ring` across every website surface.** Regenerate `public/art/emblem/emblem-ring.png` (740×740) and `art/cards/emblem/emblem-ring.png` (320×320) directly from `art/masters/emblem/emblem-ring.png` via `pnpm art` (preserving the original sage-teal ring and warm cream circular interior). Use `<Emblem variant="ring" />` in `SiteHeader` (`size={40}`, `eager`, standing beside `<Logo />`), `SiteFooter` (`size={72}`), homepage *Who’s behind this* (`size={120}`, `decorative={false}`), `error.tsx` and `global-error.tsx` (`size={96}`, `firstScreen`), `not-found.tsx` interim (`sectionArt.notFound.interim`), and Open Graph share cards (`src/lib/share-card.tsx`).
- **Delete the AI-generated mark and vector substitute.** Remove the generated `emblem-brand.png` art files (from `art/generated/`, `public/art/emblem/`, and `art/cards/emblem/`), `EMBLEM_BRAND`, the retired `icon.svg` favicon, the `<Logo integrated />` mode, unused `next.config.ts` `imageSizes` (`44`, `88`), and `--kashi-lotus-glow` / `--color-chrome-lotus`. Shipped `ART` records return to `37` (`22` kept + `15` generated).
- **Generate PNG tab and home-screen icons directly from `emblem-ring.png`.** `scripts/icons.mjs` (`pnpm icons`) uses `sharp` to render `src/app/icon.png` (192×192 RGBA PNG, transparent exterior, cream interior inside the sage-teal ring) and `src/app/apple-icon.png` (180×180 opaque RGB PNG, colour type `2`, no `tRNS`, 156×156 `emblem-ring` centered over `--color-chrome-ground`), referenced by `src/app/manifest.ts`.
- **Deploy the same official PNG assets to WorkOS AuthKit.** Upload `public/art/emblem/emblem-ring.png` (logo icon) and `src/app/icon.png` (favicon) to both WorkOS Staging and Production (`lightLogoIconPath`, `darkLogoIconPath`, `lightFaviconPath`, `darkFaviconPath`).
- **Keep `emblem-mark` in the registry for legacy redirect integrity.** `EMBLEM_MARK` (WP `#498`) remains in `src/art/emblem.ts` and `public/art/emblem/emblem-mark.png` (also restored to master colors via `pnpm art`) so FR-07 media redirects (`src/config/old-media-art.ts`) stay unbroken.

## Considered options

- **Keep `icon.svg` as a hand-drawn SVG approximation of the ringed emblem.** Rejected: approximating detailed folk illustration in minimal SVG paths produces a different mark rather than the client's actual logo, whereas a 192×192 RGBA PNG matches the real emblem pixel-for-pixel across light and dark browser tab bars.
- **Keep the emerald color-shifted copy of `emblem-ring.png` from commit `7195e15`.** Rejected: regenerating from `art/masters/emblem/emblem-ring.png` via `pnpm art` guarantees deterministic builds and preserves the client's authentic sage-teal palette.

## Consequences

- Every surface — header, footer, homepage, error pages, Open Graph share cards, browser tabs, iOS home screen, web manifest, and WorkOS AuthKit (Staging & Production) — displays the exact same official Care4Mind ringed lotus-brain emblem.
- `pnpm art` and `pnpm icons` are fully deterministic from `art/masters/emblem/emblem-ring.png`.
- All WCAG 2.5.3 (`"Care4Mind"` unbroken text node), WCAG 2.2 AA contrast, single homepage hero preload budget, `forced-colors: active`, and FR-07 redirect guarantees remain intact.
