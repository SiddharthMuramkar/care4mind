---
status: accepted
---

# Kashi Kshetra visual identity

Care4Mind adopts the **Kashi Kshetra** visual identity across the site: a hybrid-polarity palette pairing Varanasi paddy canopy chrome (`#1b4d2a`) with a sunlit daylight canvas (`#eef7e6`) and morning-ivory folios (`#fcfdf8`). It replaces the dark indigo-ground Press polarity while preserving every reading, contrast, layout, and art-provenance invariant from the rebuild.

## Visual system & hybrid polarity

- **Paddy canopy chrome (`[data-chrome]` in `src/styles/globals.css`)**: The sticky header, colophon footer, and tab/manifest theme colour (`#1b4d2a`, `--kashi-canopy`) use cream ink (`#fafdf5`), dew-green secondary labels (`#d4ecd4`), and marigold accents (`#f2b82e` / `#ffd86b`) with `color-scheme: dark`.
- **Daylight canvas (`:root` in `src/styles/globals.css`)**: The document background (`#eef7e6`, `--kashi-field`), soft pastel washes (`--color-wash-water`, `--color-wash-marigold`, `--color-wash-paddy`, `--color-wash-lotus`), feathered topic-band wash (`--color-band-paddy-base`), Luminous Kashi Dawn Spectrum stops (`--color-spectrum-mint`, `--color-spectrum-lavender`, `--color-spectrum-apricot`, `--color-spectrum-veil`), and morning-ivory folios (`#fcfdf8`, `--kashi-folio` under `[data-paper]`) set `color-scheme: light` from the first byte (`src/app/layout.tsx`, `src/app/manifest.ts`) and paint body text in deep forest ink (`#15361e`, `--kashi-ink`).
- **Botanical emerald & lotus accents**: Focus outlines (`:focus-visible`), primary actions, and primary links on daylight/paper surfaces use botanical emerald (`#1e6b35`, `--kashi-emerald`), while surface links, active indicators, and the press-spread ink (`--color-press-spread`) use lotus rose (`#b8365b` / `#912346`). All colour-token pairs are statically verified against WCAG 2.2 AA in `src/styles/contrast.ts` and `tests/unit/contrast.test.ts`.

## WCAG 2.2 AA resolution for the Varanasi paddy gradient

The Client's Varanasi paddy gradient (`#579d45` -> `#67a244` -> `#77a743`, stored as `--kashi-paddy-fresh`, `--kashi-paddy-mid`, and `--kashi-paddy-sun`) does not reach 4.5:1 text contrast against either cream white or deep forest ink. Rather than altering the Client's colours or sacrificing legibility:

- The raw paddy gradient is strictly restricted to non-text decorative elements: the 3 px header ribbon (`src/components/SiteHeader/SiteHeader.module.css`), the 8 px share-card trim (`src/lib/share-card.tsx`), and border rules; the homepage hero and lower bands use calm pastel washes (`src/app/page.module.css`) rather than raw paddy fills or repeating dot matrices.
- All text-bearing chrome pairs `#fafdf5` / `#ffd86b` against `#1b4d2a` (`--kashi-canopy`), and all daylight/folio copy pairs `#15361e` / `#355d3f` / `#1e6b35` / `#912346` against `#eef7e6` (`--kashi-field`) or `#fcfdf8` (`--kashi-folio`).

## Luminous Kashi Dawn Spectrum & institutional lockup

- **Seamless lower spectrum (`src/app/page.tsx`, `src/app/page.module.css`)**: The lower homepage bands (`How it works`, `Who’s behind this`, and the closing section) share one continuous angled dawn gradient (`--color-ground` -> `--color-spectrum-mint` -> `--color-wash-water` -> `--color-spectrum-lavender` -> `--color-wash-lotus` -> `--color-spectrum-apricot` -> `--color-wash-marigold`) overlaid with a single radial `--color-spectrum-veil` sheen. This replaces separate boxed pastel bands and `border-block` seams, retires the `--color-band-*-glow` tokens, and stays at `14` gradient candidates (`7` linear × `2` radial, within the `16`-candidate cap in `tests/e2e/axe.ts`). Every spectrum stop and its `--color-spectrum-veil` composite is verified against WCAG 2.2 AA in `src/styles/contrast.ts` and `tests/unit/contrast.test.ts`.
- **Feathered `Explore by topic` wash (`src/app/page.module.css`)**: The topic band paints a vertically feathered `--color-band-paddy-base` wash fading into `--color-ground` at top and bottom on a full-bleed `::before` layer positioned with `left: calc(50% - 50vw)` (no `transform`, so `tests/e2e/axe.ts` reads its exact geometry) and drops under `forced-colors: active`.
- **Shared `PartnerLogos` lockup (`src/components/PartnerLogos/PartnerLogos.tsx`, `src/components/PartnerLogos/PartnerLogos.module.css`)**: Institutional attribution for IIT Bombay-SJMSOM and HUA is shared between `Who’s behind this` (`variant="section"` in `src/app/page.tsx`) and `SiteFooter` (`variant="footer"` in `src/components/SiteFooter/SiteFooter.tsx`). Both partner marks sit on morning-ivory plaques (`--color-partner-plaque`) with `alt=""` so the surrounding caption carries the accessible attribution without inflating main-region image roles.

## Madhubani & Gond folk ornament

- **Madhubani (Mithila) frames**: The hero `Folio` (`src/components/Folio/Folio.tsx`, `src/components/Folio/Folio.module.css`) carries a double-line botanical emerald and `kachni` hairline frame with four lotus-diamond `FrameCorners`, shared with illuminated `VerseCard` (`src/components/prose/VerseCard.tsx`) and featured homepage cards. `MedallionRing` (`src/components/art/MedallionRing.tsx`) adds a double botanical hairline and marigold-dotted crown.
- **Gond dot rhythm & irrigation waves**: `FolkBorder` (`src/components/art/FolkBorder.tsx`) combines repeating *bindu* dot clusters with undulating irrigation wave paths. `KarmaCycle` (`src/components/art/KarmaCycle.tsx`, `src/components/art/KarmaCycle.module.css`) renders the five stages and arrows in five distinct 3:1+ topic hues (lotus rose, water deep, marigold saffron, paddy leaf, peacock amethyst) with stage-tinted node plates and a dashed marigold-ivory centre. All ornaments simplify to `CanvasText` / `Canvas` under `forced-colors: active`.

## Header Emblem elevation & image budgets

- `SiteHeader` (`src/components/SiteHeader/SiteHeader.tsx`) displays the contrast-lifted `emblem-ring` `Emblem` at `size={40}` with `eager` loading (`loading="eager"`, `fetchPriority="low"`) inside a subtle sunlit paddy-dew aura beside the `Care4Mind` wordmark (`src/components/Logo/Logo.tsx`).
- Because `eager` avoids `fetchPriority="high"`, the homepage keeps strictly one `<link rel="preload" as="image">` for the `firstScreen` hero `Plate`.
- `next.config.ts` adds `40` and `80` to `images.imageSizes` for the 1x and 2x header `Emblem` while keeping unconfigured widths (such as `96`) returning HTTP 400.

## Curated art suite & contact-sheet alignment

- ElevenLabs MCP generated `15` new folk-art assets stored under `art/generated/` and shipped in `public/art/` and `src/art/registry.ts` (all `approved: true`, bringing shipped `ART` records to `37`: `22` kept from the old site + `15` generated):
  - `3` Plates: `plate-varanasi-paddy` (new lead of `heroPlates` in `src/art/assign.ts`), `plate-inner-blossoming` (third hero Plate), and `plate-404` (fulfilling the 404 slot).
  - `6` Stickers: `sticker-self`, `sticker-values`, `sticker-gunas`, `sticker-library`, `sticker-book-lotus`, and `sticker-palm-leaf`.
  - `6` *Pothi* manuscripts: `pothi-bhagavad-gita`, `pothi-dhammapada`, `pothi-sadhana-panchakam`, `pothi-sushruta-samhita`, `pothi-vedanta-sara`, and `pothi-yoga-sutra`.
- Both `Emblem` files (`emblem-ring`, `emblem-mark` in `src/art/emblem.ts`) received contrast and pastel lift while preserving the Client's lotus-in-brain geometry, with `icon.svg` (later replaced by `src/app/icon.png` in ADR-0009) and `apple-icon.png` (`src/app/apple-icon.png`, drawn by `scripts/icons.mjs`) updated to `#1b4d2a` / `#ffd86b` / `#fafdf5`.
- The contact-sheet tool (`scripts/art/sheet.mjs`) reads `--kashi-folio`, `--kashi-canopy`, `--kashi-field`, and `--kashi-ink` for its `paper` and `canopy` grounds. The remaining `19` Concept Plates stay unfulfilled in `src/art/slots.ts`.

## Considered options

- **Text directly on the Varanasi paddy gradient (`#579d45`–`#77a743`).** Rejected because neither `#fafdf5` nor `#15361e` meets WCAG 2.2 AA 4.5:1 across the gradient stops; restricting the gradient to non-text bands keeps the Client's exact colours prominent without failing contrast.
- **Replacing the kept Press-era Plates or Emblem geometry.** Rejected per ADR-0005 (`docs/adr/0005-the-clients-pictures.md`): the Client's `22` kept pictures stay untouched in composition, while newly generated assets expand the suite and lead the hero viewer.

## Consequences

- `src/styles/globals.css`, `src/styles/contrast.ts`, and `src/lib/share-card.tsx` share Kashi Kshetra primitive and semantic tokens, enforced by `tests/unit/contrast.test.ts` and `tests/unit/share-card.test.ts`.
- Adding the `40` px header `Emblem` keeps image weight within budget (`<= 120 KB` mobile first screen, `<= 350 KB` desktop homepage, `<= 20 KB` sticker at `w=224`, `<= 120 KB` plate at `w=750`).
- The `19` remaining Concept slots in `src/art/slots.ts` continue to fall back to each topic's `Sticker` at the page head and remain bare on Concept cards until generated and approved.
