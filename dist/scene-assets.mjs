const assetRoot = new URL('./assets/',import.meta.url);

// Case data uses asset-relative names, never executable URL syntax.
export function sceneImageURL(name) {
  if (typeof name !== 'string' ||
      !/^(?:[a-z0-9_-]+\/)*[a-z0-9_-][a-z0-9._-]*\.(?:png|svg|webp)$/i.test(name) ||
      name.trim() !== name) return null;
  const image = new URL(name,assetRoot);
  return image.origin === assetRoot.origin && image.pathname.startsWith(assetRoot.pathname) ? image.href : null;
}
