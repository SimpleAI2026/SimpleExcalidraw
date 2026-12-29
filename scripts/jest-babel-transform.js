const baseTransformer = require("react-scripts/config/jest/babelTransform.js");

function normalizeSource(src, filename) {
  const normalizedPath = String(filename).replace(/\\/g, "/");
  if (normalizedPath.endsWith("/src/vendor/simplechat/simplechat.min.js")) {
    return src.replace(/\bimport\.meta\.env\b/g, "({})");
  }
  return src;
}

module.exports = {
  process(sourceText, sourcePath, ...rest) {
    return baseTransformer.process(
      normalizeSource(sourceText, sourcePath),
      sourcePath,
      ...rest,
    );
  },
  ...(typeof baseTransformer.processAsync === "function"
    ? {
        processAsync(sourceText, sourcePath, ...rest) {
          return baseTransformer.processAsync(
            normalizeSource(sourceText, sourcePath),
            sourcePath,
            ...rest,
          );
        },
      }
    : {}),
  getCacheKey(sourceText, sourcePath, ...rest) {
    const key = baseTransformer.getCacheKey(
      normalizeSource(sourceText, sourcePath),
      sourcePath,
      ...rest,
    );
    return `${key}:simplechat-import-meta-v1`;
  },
  ...(typeof baseTransformer.getCacheKeyAsync === "function"
    ? {
        async getCacheKeyAsync(sourceText, sourcePath, ...rest) {
          const key = await baseTransformer.getCacheKeyAsync(
            normalizeSource(sourceText, sourcePath),
            sourcePath,
            ...rest,
          );
          return `${key}:simplechat-import-meta-v1`;
        },
      }
    : {}),
  ...(baseTransformer.canInstrument !== undefined
    ? {
        canInstrument:
          typeof baseTransformer.canInstrument === "function"
            ? baseTransformer.canInstrument.bind(baseTransformer)
            : baseTransformer.canInstrument,
      }
    : {}),
  normalizeSource,
};
