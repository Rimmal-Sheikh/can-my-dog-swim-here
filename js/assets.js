// Versioned URLs for data files. index.html sets window.ASSET_V (content hashes) via scripts/stamp.mjs,
// so a deploy never serves new code with cached old data or the other way round.
export function assetUrl(path) {
  const v = globalThis.ASSET_V?.[path];
  return v ? `${path}?v=${v}` : path;
}
