---
status: accepted
---

# Build the site with Next.js, starting with the front end

The new site is built with Next.js 16 (App Router) and React 19.3, in strict TypeScript, managed with pnpm. The developer chose this on 2026-10-27 so implementation could start with the front end. The framework is the hardest part of the code to swap later, so choosing it early lets the team keep and build on the initial front-end code.

Next.js works with the content back ends considered for Vercel and Neon and supports the selected motion and accessibility libraries. Its font loader self-hosts the fonts needed for IAST and Devanagari. It also runs on Vercel (ADR-0002) with no extra setup.

## Considered options

- **Astro 7.** It ships the least JavaScript by default, which helps speed (NFR-02). Payload, the leading content back end considered, runs inside Next.js. The shortlisted accessible-component libraries require React, so they would need React islands in Astro.
- **SvelteKit 3.** Ark UI would be its only shortlisted accessible-component library, and its Svelte package lags the others.
- **Defer the framework choice.** Choosing later would mean redoing the initial front-end work.

## Consequences

- The content back end, search, media storage and editor login were open when this decision was made. Pages read local files through a typed content module, so a back end can replace it without changing the pages.
- The front end uses Tailwind CSS 4 tokens, CSS Modules and Base UI. Motion uses CSS and React's `<ViewTransition>`. The Motion library was removed after its last use.
- Whoever maintains the site after handover (FR-09) inherits a Next.js and React codebase.
