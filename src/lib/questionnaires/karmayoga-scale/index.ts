/**
 * Public entry for KarmaYoga Scale scoring and interpretation copy.
 *
 * Intentionally excludes `./pdf` and `./woff` so `pdf-lib` and `@pdf-lib/fontkit`
 * stay out of initial client bundles; import `@/lib/questionnaires/karmayoga-scale/pdf`
 * dynamically on demand instead.
 */
export * from './interpretations'
export * from './scoring'
