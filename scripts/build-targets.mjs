// Where a build writes, from the root of the project. The page that is tried is written every time. The page that is
// published, and the cover beside it, are written only when asked for with --release, so that building while working
// never changes what the public sees.
export function buildTargets(args, coverFilename) {
  const release = args.includes('--release');
  return {
    pages: ['outputs/drift-dna.html', ...(release ? ['docs/index.html'] : [])],
    covers: release ? [`docs/${coverFilename}`] : [],
  };
}
