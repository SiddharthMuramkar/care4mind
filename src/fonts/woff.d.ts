// A WOFF font file imported as a Turbopack asset resolves to its static URL.
declare module '*.woff' {
  const url: string
  export default url
}
