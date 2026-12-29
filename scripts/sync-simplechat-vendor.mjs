import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);

export const REPO_ROOT = path.resolve(fileURLToPath(import.meta.url), "../..");
export const SOURCE_REPO = "SimpleAI2026/SimpleChat";
export const PROVENANCE_BEGIN = "<!-- BEGIN SC-PROVENANCE -->";
export const PROVENANCE_END = "<!-- END SC-PROVENANCE -->";
export const INDEX_DTS_CONTENT = 'export * from "./simplechat.min.js";\n';

const DEFAULT_README =
  "# Vendored SimpleChat browser build\n\n" +
  "本目录包含上游 SimpleChat 单文件 ESM 构建（`simplechat.min.js`）、自包含类型声明\n" +
  "（`simplechat.min.d.ts`，`index.d.ts` 转出口）、来源清单 `simplechat.manifest.json`、\n" +
  "第三方许可全文 `LICENSES.txt` 以及手写转发入口 `index.js`。\n\n" +
  "请勿手工修改或格式化 `simplechat.min.js` / `simplechat.min.d.ts`。在本仓库根目录运行\n" +
  "`yarn sync:simplechat` 可从干净上游重新构建并原子更新本目录产物。\n";

const DEFAULT_SOURCE_DIR = path.resolve(REPO_ROOT, "..", "SimpleChat");
const GIT_DIRTY_PATHS = [
  "packages",
  "scripts",
  "package.json",
  "yarn.lock",
  "tsconfig.json",
];
const EXCLUDED_GENERATED_SOURCE = "packages/element/src/styles.ts";
const HEX_40_RE = /^[0-9a-f]{40}$/i;

function requireValue(args, index, flag) {
  const value = args[index + 1];
  if (!value || value.startsWith("--")) {
    throw new Error(`${flag} requires a non-empty value`);
  }
  return value;
}

export function parseArgs(argv = []) {
  const rawArgs = Array.from(argv).filter((arg) => arg !== "--");
  const options = {
    help: false,
    source: undefined,
    dist: undefined,
    target: path.join(REPO_ROOT, "src", "vendor", "simplechat"),
    allowDirty: false,
    licenseSource: undefined,
  };

  for (let i = 0; i < rawArgs.length; i++) {
    const arg = rawArgs[i];
    if (arg === "--help") {
      return { ...options, help: true };
    }
    if (arg === "--source") {
      options.source = path.resolve(requireValue(rawArgs, i, arg));
      i++;
    } else if (arg === "--dist") {
      options.dist = path.resolve(requireValue(rawArgs, i, arg));
      i++;
    } else if (arg === "--target") {
      options.target = path.resolve(requireValue(rawArgs, i, arg));
      i++;
    } else if (arg === "--allow-dirty") {
      options.allowDirty = true;
    } else if (arg === "--license-source") {
      options.licenseSource = path.resolve(requireValue(rawArgs, i, arg));
      i++;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (options.source && options.dist) {
    throw new Error("--source and --dist are mutually exclusive");
  }
  if (!options.source && !options.dist) {
    options.source = DEFAULT_SOURCE_DIR;
  }
  return options;
}

export function sha256Hex(data) {
  return createHash("sha256").update(data).digest("hex");
}

function parsePorcelainPath(line) {
  const body = line.slice(3).trim();
  const renamed = body.includes(" -> ") ? body.split(" -> ").pop() : body;
  return renamed.replace(/^"|"$/g, "");
}

export function computeDirty(porcelainOutput) {
  const lines = String(porcelainOutput || "")
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0);
  const dirtyFiles = lines.filter(
    (line) => parsePorcelainPath(line) !== EXCLUDED_GENERATED_SOURCE,
  );
  return { dirty: dirtyFiles.length > 0, dirtyFiles };
}

export function mergeManifest(manifest, { dirty }) {
  return {
    ...manifest,
    dirty: Boolean(dirty),
    sourceRepo: SOURCE_REPO,
  };
}

export function buildProvenanceBlock({
  commit,
  version,
  dirty,
  jsSha256,
  dtsSha256,
  sourceRepo = SOURCE_REPO,
}) {
  const inner = [
    `- sourceRepo: ${sourceRepo}`,
    `- sourceCommit: ${commit}`,
    `- version: ${version}`,
    `- dirty: ${dirty ? "true" : "false"}`,
    `- sha256 (simplechat.min.js): ${jsSha256}`,
    `- sha256 (simplechat.min.d.ts): ${dtsSha256}`,
    "",
    "Update command (run from this repository root):",
    "",
    "```bash",
    "yarn sync:simplechat",
    "# From a specific upstream checkout:",
    "yarn sync:simplechat -- --source ../SimpleChat",
    "# From a prebuilt upstream dist directory:",
    "yarn sync:simplechat -- --dist ../SimpleChat/dist",
    "```",
  ].join("\n");
  return `${PROVENANCE_BEGIN}\n${inner}\n${PROVENANCE_END}`;
}

function countOccurrences(text, needle) {
  return text.split(needle).length - 1;
}

export function updateReadmeProvenance(readmeText, block) {
  const text = String(readmeText ?? "");
  const beginCount = countOccurrences(text, PROVENANCE_BEGIN);
  const endCount = countOccurrences(text, PROVENANCE_END);

  if (beginCount === 0 && endCount === 0) {
    const separator =
      text.length === 0
        ? ""
        : text.endsWith("\n\n")
        ? ""
        : text.endsWith("\n")
        ? "\n"
        : "\n\n";
    return `${text}${separator}${block}\n`;
  }

  if (
    beginCount === 1 &&
    endCount === 1 &&
    text.indexOf(PROVENANCE_BEGIN) < text.indexOf(PROVENANCE_END)
  ) {
    const beginIdx = text.indexOf(PROVENANCE_BEGIN);
    const endIdx = text.indexOf(PROVENANCE_END);
    const prefix = text.slice(0, beginIdx + PROVENANCE_BEGIN.length);
    const suffix = text.slice(endIdx);
    const inner = block.startsWith(`${PROVENANCE_BEGIN}\n`)
      ? block.slice(
          PROVENANCE_BEGIN.length,
          block.length - PROVENANCE_END.length,
        )
      : `\n${block}\n`;
    return `${prefix}${inner}${suffix}`;
  }

  throw new Error(
    `Invalid provenance markers in README.md: BEGIN count=${beginCount}, END count=${endCount} ` +
      "(expected both absent, or each present exactly once with BEGIN before END)",
  );
}

function stripJsComments(code) {
  return code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");
}

function namesFromExportClauses(code, clauseRe) {
  const names = new Set();
  const re = new RegExp(clauseRe.source, "g");
  let match = re.exec(code);
  while (match) {
    for (const part of match[1].split(",")) {
      const token = part.trim();
      if (!token || token.startsWith("type ")) {
        continue;
      }
      const asMatch = token.match(/\s+as\s+([^\s]+)$/);
      const name = asMatch ? asMatch[1] : token;
      if (name) {
        names.add(name);
      }
    }
    match = re.exec(code);
  }
  return Array.from(names).sort();
}

export function extractExportNames(code) {
  return namesFromExportClauses(String(code), /\bexport\s*\{([^}]*)\}/);
}

export function extractReExportNames(code) {
  return namesFromExportClauses(
    stripJsComments(String(code)),
    /\bexport\s*\{([^}]*)\}\s*from\s*["'][^"']+["']/,
  );
}

export function validateDtsSelfContained(dtsText) {
  if (dtsText.includes("@simplechat/")) {
    throw new Error("simplechat.min.d.ts references @simplechat/* packages");
  }
  if (
    /\bfrom\s+["'][^"']*packages\//.test(dtsText) ||
    /\bimport\s*\(\s*["'][^"']*packages\//.test(dtsText)
  ) {
    throw new Error(
      "simplechat.min.d.ts contains packages/ source imports (not self-contained)",
    );
  }
}

function loadSemver() {
  try {
    return require("semver");
  } catch {
    return null;
  }
}

function minimalNodeVersionSatisfies(version, range) {
  const parse = (v) =>
    v
      .trim()
      .replace(/^v/, "")
      .split(".")
      .map((n) => parseInt(n, 10) || 0);
  const cmp = (a, b) => {
    for (let i = 0; i < 3; i++) {
      if ((a[i] || 0) !== (b[i] || 0)) {
        return (a[i] || 0) - (b[i] || 0);
      }
    }
    return 0;
  };
  const ver = parse(version);
  const [major] = ver;
  const clauses = String(range)
    .split("||")
    .map((s) => s.trim());
  return clauses.some((clause) => {
    const tokens = clause.split(/\s+/).filter(Boolean);
    return tokens.every((token) => {
      if (token.startsWith(">=")) {
        return cmp(ver, parse(token.slice(2))) >= 0;
      }
      if (token.startsWith("^")) {
        return major === parse(token.slice(1))[0];
      }
      return true;
    });
  });
}

function assertNodeEngine(sourceDir) {
  const pkgPath = path.join(sourceDir, "package.json");
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  const range = pkg?.engines?.node;
  if (!range || typeof range !== "string") {
    return;
  }
  const semver = loadSemver();
  const ok = semver
    ? semver.satisfies(process.versions.node, range)
    : minimalNodeVersionSatisfies(process.versions.node, range);
  if (!ok) {
    throw new Error(
      `Node ${process.versions.node} does not satisfy upstream engines.node "${range}" (${sourceDir})`,
    );
  }
}

function gitCapture(cwd, args) {
  return execFileSync("git", ["-C", cwd, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function gitPorcelainStatus(dir) {
  return gitCapture(dir, ["status", "--porcelain", "--", ...GIT_DIRTY_PATHS]);
}

function assertFileExists(filePath, label) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    throw new Error(`${label} not found: ${filePath}`);
  }
}

function formatDirtyError(context, dirtyFiles, extraNote) {
  const lines = [
    `${context} has uncommitted changes and --allow-dirty was not passed.`,
    ...dirtyFiles.map((line) => `  ${line}`),
  ];
  if (extraNote) {
    lines.push(extraNote);
  }
  return new Error(lines.join("\n"));
}

function runSourceMode(options) {
  const sourceDir = options.source;
  assertFileExists(
    path.join(sourceDir, "scripts", "build-min.mjs"),
    "Upstream build script",
  );
  assertFileExists(
    path.join(sourceDir, "package.json"),
    "Upstream package.json",
  );
  assertNodeEngine(sourceDir);

  let inGit = false;
  let preDirty = { dirty: false, dirtyFiles: [] };
  try {
    const head = gitCapture(sourceDir, ["rev-parse", "HEAD"]).trim();
    if (!HEX_40_RE.test(head)) {
      throw new Error(`Unexpected git HEAD "${head}" in ${sourceDir}`);
    }
    inGit = true;
    preDirty = computeDirty(gitPorcelainStatus(sourceDir));
  } catch (err) {
    if (inGit) {
      throw err;
    }
    if (!options.allowDirty) {
      throw new Error(
        `--source ${sourceDir} is not inside a git repository; pass --allow-dirty to proceed (records dirty:true)`,
      );
    }
    preDirty = { dirty: true, dirtyFiles: [] };
  }

  if (preDirty.dirty && !options.allowDirty) {
    throw formatDirtyError(`Upstream source ${sourceDir}`, preDirty.dirtyFiles);
  }

  execFileSync(process.execPath, ["scripts/build-min.mjs", "--no-copy"], {
    cwd: sourceDir,
    stdio: "inherit",
    env: { ...process.env },
  });

  let postStylesDiff = "";
  if (inGit) {
    postStylesDiff = gitCapture(sourceDir, [
      "diff",
      "--",
      EXCLUDED_GENERATED_SOURCE,
    ]);
  }
  const dirty = preDirty.dirty || Boolean(postStylesDiff.trim()) || !inGit;
  if (dirty && !options.allowDirty) {
    throw formatDirtyError(
      `Upstream source ${sourceDir} after build`,
      preDirty.dirtyFiles,
      postStylesDiff.trim()
        ? `Post-build diff in ${EXCLUDED_GENERATED_SOURCE}:\n${postStylesDiff}`
        : undefined,
    );
  }

  return {
    distDir: path.join(sourceDir, "dist"),
    licenseRoot: options.licenseSource || sourceDir,
    dirty,
  };
}

// `distDir` under `<toplevel>/node_modules` (e.g. node_modules/.cache test fixtures) belongs
// to an outer repository, not to an upstream SimpleChat checkout; treat it as non-git so
// fixtures must pass --allow-dirty and are recorded with dirty:true.
export function findDistGitRoot(distDir) {
  let top;
  try {
    top = gitCapture(distDir, ["rev-parse", "--show-toplevel"]).trim();
  } catch {
    return null;
  }
  if (!top) {
    return null;
  }
  const resolvedTop = path.resolve(top);
  const resolvedDist = path.resolve(distDir);
  const nmDir = path.join(resolvedTop, "node_modules");
  if (resolvedDist === nmDir || resolvedDist.startsWith(nmDir + path.sep)) {
    return null;
  }
  if (
    resolvedDist !== resolvedTop &&
    !resolvedDist.startsWith(resolvedTop + path.sep)
  ) {
    return null;
  }
  return resolvedTop;
}

function runDistMode(options) {
  const distDir = options.dist;
  const gitRoot = findDistGitRoot(distDir);
  let dirty;
  let dirtyFiles = [];

  if (gitRoot) {
    const status = computeDirty(gitPorcelainStatus(distDir));
    dirty = status.dirty;
    dirtyFiles = status.dirtyFiles;
    if (dirty && !options.allowDirty) {
      throw formatDirtyError(`Git repository for dist ${distDir}`, dirtyFiles);
    }
  } else {
    if (!options.allowDirty) {
      throw new Error(
        `--dist ${distDir} is not inside an eligible git repository; ` +
          "pass --allow-dirty explicitly to record dirty:true",
      );
    }
    dirty = true;
  }

  return {
    distDir,
    licenseRoot:
      options.licenseSource ||
      gitRoot ||
      path.resolve(REPO_ROOT, "..", "SimpleChat"),
    dirty,
  };
}

function buildLicensesText(licenseRoot) {
  const upstreamLicensePath = path.join(licenseRoot, "LICENSE");
  const markedLicensePath = path.join(
    licenseRoot,
    "node_modules",
    "marked",
    "LICENSE.md",
  );
  assertFileExists(upstreamLicensePath, "Upstream LICENSE");
  assertFileExists(markedLicensePath, "Marked LICENSE.md");
  const upstreamLicense = fs.readFileSync(upstreamLicensePath, "utf8");
  const markedLicense = fs.readFileSync(markedLicensePath, "utf8");
  if (!upstreamLicense.trim() || !markedLicense.trim()) {
    throw new Error(`License files under ${licenseRoot} must be non-empty`);
  }

  const separator = "=".repeat(78);
  return [
    separator,
    "SimpleChat (https://github.com/SimpleAI2026/SimpleChat) — LICENSE",
    separator,
    "",
    upstreamLicense.replace(/\s*$/, "\n"),
    "",
    separator,
    "marked (https://github.com/markedjs/marked) — node_modules/marked/LICENSE.md",
    separator,
    "",
    markedLicense.replace(/\s*$/, "\n"),
  ].join("\n");
}

export function prepareVendorFiles(options, modeInfo) {
  const targetDir = options.target;
  const { distDir, licenseRoot, dirty } = modeInfo;

  const jsPath = path.join(distDir, "simplechat.min.js");
  const dtsPath = path.join(distDir, "simplechat.min.d.ts");
  const manifestPath = path.join(distDir, "simplechat.manifest.json");
  assertFileExists(jsPath, "simplechat.min.js");
  assertFileExists(dtsPath, "simplechat.min.d.ts");
  assertFileExists(manifestPath, "simplechat.manifest.json");

  const jsBuf = fs.readFileSync(jsPath);
  const dtsBuf = fs.readFileSync(dtsPath);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

  const jsSha256 = sha256Hex(jsBuf);
  const dtsSha256 = sha256Hex(dtsBuf);
  if (manifest.sha256 !== jsSha256) {
    throw new Error(
      `Manifest sha256 (${manifest.sha256}) does not match simplechat.min.js bytes (${jsSha256})`,
    );
  }
  if (!manifest.files || manifest.files["simplechat.min.js"] !== jsSha256) {
    throw new Error("Manifest files['simplechat.min.js'] hash mismatch");
  }
  if (manifest.files["simplechat.min.d.ts"] !== dtsSha256) {
    throw new Error("Manifest files['simplechat.min.d.ts'] hash mismatch");
  }
  if (
    typeof manifest.sourceCommit !== "string" ||
    !HEX_40_RE.test(manifest.sourceCommit)
  ) {
    throw new Error(
      `Manifest sourceCommit is not a 40-char hex SHA: ${manifest.sourceCommit}`,
    );
  }
  if (typeof manifest.version !== "string" || !manifest.version) {
    throw new Error("Manifest version must be a non-empty string");
  }

  validateDtsSelfContained(dtsBuf.toString("utf8"));

  const minExports = extractExportNames(jsBuf.toString("utf8"));
  if (minExports.length === 0) {
    throw new Error("No static exports found in simplechat.min.js");
  }
  const indexJsPath = path.join(targetDir, "index.js");
  if (fs.existsSync(indexJsPath)) {
    const reExports = extractReExportNames(
      fs.readFileSync(indexJsPath, "utf8"),
    );
    if (
      reExports.length !== minExports.length ||
      reExports.some((name, idx) => name !== minExports[idx])
    ) {
      const actual = reExports.join(", ");
      const expected = minExports.join(", ");
      throw new Error(
        `Export mismatch between ${indexJsPath} (${actual}) and simplechat.min.js (${expected})`,
      );
    }
  }

  const licensesText = buildLicensesText(licenseRoot);

  const readmePath = path.join(targetDir, "README.md");
  const readmeExists = fs.existsSync(readmePath);
  const currentReadme = readmeExists
    ? fs.readFileSync(readmePath, "utf8")
    : DEFAULT_README;
  const provenanceBlock = buildProvenanceBlock({
    commit: manifest.sourceCommit,
    version: manifest.version,
    dirty,
    jsSha256,
    dtsSha256,
  });
  const nextReadme = updateReadmeProvenance(currentReadme, provenanceBlock);

  const nextManifest = mergeManifest(manifest, { dirty });
  return {
    files: [
      { name: "simplechat.min.js", data: jsBuf },
      { name: "simplechat.min.d.ts", data: dtsBuf },
      {
        name: "simplechat.manifest.json",
        data: `${JSON.stringify(nextManifest, null, 2)}\n`,
      },
      { name: "index.d.ts", data: INDEX_DTS_CONTENT },
      { name: "LICENSES.txt", data: licensesText },
      { name: "README.md", data: nextReadme },
    ],
    manifest: nextManifest,
  };
}

function writeFilesAtomically(targetDir, files) {
  fs.mkdirSync(targetDir, { recursive: true });
  const staged = [];
  try {
    for (const { name, data } of files) {
      const tmpPath = path.join(targetDir, `.tmp-${name}-${process.pid}`);
      fs.writeFileSync(tmpPath, data);
      staged.push({ tmpPath, destPath: path.join(targetDir, name) });
    }
    for (const { tmpPath, destPath } of staged) {
      fs.renameSync(tmpPath, destPath);
    }
  } finally {
    for (const { tmpPath } of staged) {
      if (fs.existsSync(tmpPath)) {
        fs.rmSync(tmpPath, { force: true });
      }
    }
  }
}

export function runSync(options) {
  const modeInfo = options.dist ? runDistMode(options) : runSourceMode(options);
  const prepared = prepareVendorFiles(options, modeInfo);
  writeFilesAtomically(options.target, prepared.files);
  return prepared.manifest;
}

export function printHelp() {
  const help = [
    "Usage: node scripts/sync-simplechat-vendor.mjs [options]",
    "",
    "Synchronize the vendored SimpleChat browser bundle into this repository.",
    "",
    "Modes (mutually exclusive; default is --source <repoRoot>/../SimpleChat):",
    "  --source <dir>          Build from an upstream SimpleChat checkout via",
    "                          `node scripts/build-min.mjs --no-copy` (never passes --with-env,",
    "                          never copies into sibling repositories).",
    "  --dist <dir>            Copy prebuilt artifacts from an upstream dist directory",
    "                          (simplechat.min.js, simplechat.min.d.ts, simplechat.manifest.json).",
    "",
    "Common options:",
    "  --target <dir>          Destination vendor directory",
    "                          (default: <repoRoot>/src/vendor/simplechat).",
    "  --allow-dirty           Allow syncing a dirty or non-git source/dist;",
    "                          records dirty:true in simplechat.manifest.json.",
    "                          Non-git dist directories require this flag.",
    "  --license-source <dir>  Upstream repository root providing LICENSE and",
    "                          node_modules/marked/LICENSE.md.",
    "  --help                  Print this help and exit 0 without writing any files.",
    "",
    "Examples (Yarn Classic passes `--` through, which is also ignored):",
    "  yarn sync:simplechat",
    "  yarn sync:simplechat -- --source ../SimpleChat",
    "  yarn sync:simplechat -- --dist ../SimpleChat/dist",
  ].join("\n");
  console.log(help);
}

export function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (options.help) {
    printHelp();
    return null;
  }
  const manifest = runSync(options);
  console.log(
    `[sync:simplechat] Wrote ${options.target} (version=${manifest.version}, commit=${manifest.sourceCommit}, dirty=${manifest.dirty})`,
  );
  return manifest;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(
      `[sync:simplechat] ERROR: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    process.exit(1);
  }
}
