const fs = require("fs");

const ANCHOR = "    optimization: {\n      minimize: isEnvProduction,\n";
const PATCH_LINE =
  "      innerGraph: false, // innergraph-simplechat-patch: keep vendor helper imports bound\n";

const applyInnerGraphPatch = (source) => {
  if (source.includes("innergraph-simplechat-patch")) {
    return source;
  }
  const first = source.indexOf(ANCHOR);
  if (first < 0 || source.indexOf(ANCHOR, first + ANCHOR.length) >= 0) {
    throw new Error(
      "Unexpected react-scripts webpack.config.js structure: cannot apply optimization.innerGraph patch safely.",
    );
  }
  return (
    source.slice(0, first) +
    ANCHOR +
    PATCH_LINE +
    source.slice(first + ANCHOR.length)
  );
};

const patchInstalledReactScripts = () => {
  let configPath;
  try {
    configPath = require.resolve("react-scripts/config/webpack.config.js");
  } catch {
    return;
  }
  const before = fs.readFileSync(configPath, "utf8");
  const after = applyInnerGraphPatch(before);
  if (after !== before) {
    fs.writeFileSync(configPath, after, "utf8");
    console.log(
      "Patched react-scripts webpack config: optimization.innerGraph = false (SimpleChat vendor helper compatibility).",
    );
  }
};

if (require.main === module) {
  patchInstalledReactScripts();
}

module.exports = {
  ANCHOR,
  PATCH_LINE,
  applyInnerGraphPatch,
  patchInstalledReactScripts,
};
