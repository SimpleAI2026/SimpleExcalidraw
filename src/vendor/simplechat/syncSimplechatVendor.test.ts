import { spawnSync } from "child_process";
import crypto from "crypto";
import fs from "fs";
import path from "path";

const SCRIPT_PATH = path.resolve(
  __dirname,
  "../../../scripts/sync-simplechat-vendor.mjs",
);
const CACHE_ROOT = path.resolve(
  __dirname,
  "../../../node_modules/.cache/sc-sync-tests",
);
const UPSTREAM_ROOT = path.resolve(__dirname, "../../../../SimpleChat");
const SOURCE_COMMIT = "d17a317defdbab192870b123c2e228200243843d";
const BEGIN_MARK = "<!-- BEGIN SC-PROVENANCE -->";
const END_MARK = "<!-- END SC-PROVENANCE -->";

const EXPECTED_EXPORTS = [
  "DEFAULT_MODEL",
  "SC_NARROW_BREAKPOINT",
  "SC_WIDTH_DEFAULT",
  "SC_WIDTH_MAX",
  "SC_WIDTH_MIN",
  "SC_WIDTH_STORAGE_KEY",
  "SimpleChatElement",
  "clampSidebarWidth",
  "getTheme",
  "getThemeCss",
  "listThemes",
  "loadSidebarWidth",
  "saveSidebarWidth",
];

function sha256Hex(data: Buffer): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function buildFixtureMinJs(): string {
  const lines = EXPECTED_EXPORTS.map(
    (name, index) =>
      `const ${name} = ${name === "SimpleChatElement" ? '"FakeElement"' : JSON.stringify(`val-${index}`)};`,
  );
  lines.push(`export { ${EXPECTED_EXPORTS.join(", ")} };`);
  return `${lines.join("\n")}\n`;
}

function buildFixtureDts(): string {
  const decls = EXPECTED_EXPORTS.map((name) =>
    name === "SimpleChatElement"
      ? "export declare class SimpleChatElement extends HTMLElement {}"
      : `export declare const ${name}: string;`,
  );
  return `${decls.join("\n")}\n`;
}

function buildIndexJs(names: string[] = EXPECTED_EXPORTS): string {
  return `export {\n  ${names.join(",\n  ")},\n} from "./simplechat.min.js";\n`;
}

interface FixtureDist {
  jsBuf: Buffer;
  dtsBuf: Buffer;
  manifest: {
    name: string;
    version: string;
    sourceCommit: string;
    sha256: string;
    files: Record<string, string>;
  };
}

function writeFixtureDist(distDir: string): FixtureDist {
  fs.mkdirSync(distDir, { recursive: true });
  const jsBuf = Buffer.from(buildFixtureMinJs(), "utf8");
  const dtsBuf = Buffer.from(buildFixtureDts(), "utf8");
  const manifest = {
    name: "simplechat",
    version: "0.2.0",
    sourceCommit: SOURCE_COMMIT,
    sha256: sha256Hex(jsBuf),
    files: {
      "simplechat.min.js": sha256Hex(jsBuf),
      "simplechat.min.d.ts": sha256Hex(dtsBuf),
    },
  };
  fs.writeFileSync(path.join(distDir, "simplechat.min.js"), jsBuf);
  fs.writeFileSync(path.join(distDir, "simplechat.min.d.ts"), dtsBuf);
  fs.writeFileSync(
    path.join(distDir, "simplechat.manifest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  return { jsBuf, dtsBuf, manifest };
}

interface PreparedTarget {
  targetDir: string;
  originals: Map<string, Buffer>;
}

function writeTargetFile(targetDir: string, name: string, data: string | Buffer) {
  fs.writeFileSync(path.join(targetDir, name), data);
}

function makeTarget(
  baseDir: string,
  options: { indexNames?: string[] | null; readme?: string } = {},
): PreparedTarget {
  const targetDir = path.join(baseDir, "target");
  fs.mkdirSync(targetDir, { recursive: true });
  const originals = new Map<string, Buffer>();
  const seed: Array<[string, string | Buffer]> = [
    ["sentinel.bin", Buffer.from([0, 1, 2, 127, 128, 255, 65, 66])],
    ["simplechat.min.js", Buffer.from("OLD-JS-SENTINEL-BYTES\n", "utf8")],
    ["simplechat.min.d.ts", Buffer.from("OLD-DTS-SENTINEL-BYTES\n", "utf8")],
    ["simplechat.manifest.json", '{"oldManifestSentinel":true}\n'],
  ];
  for (const [name, content] of seed) {
    writeTargetFile(targetDir, name, content);
  }
  if (options.indexNames !== null) {
    const idx = buildIndexJs(options.indexNames || EXPECTED_EXPORTS);
    seed.push(["index.js", idx]);
    writeTargetFile(targetDir, "index.js", idx);
  }
  if (options.readme !== undefined) {
    seed.push(["README.md", options.readme]);
    writeTargetFile(targetDir, "README.md", options.readme);
  }
  for (const [name] of seed) {
    originals.set(name, fs.readFileSync(path.join(targetDir, name)));
  }
  return { targetDir, originals };
}

function expectTargetFilesUnchanged(prepared: PreparedTarget) {
  const currentNames = fs.readdirSync(prepared.targetDir).sort();
  const expectedNames = Array.from(prepared.originals.keys()).sort();
  expect(currentNames).toEqual(expectedNames);
  for (const [name, buf] of prepared.originals) {
    expect(fs.readFileSync(path.join(prepared.targetDir, name)).equals(buf)).toBe(
      true,
    );
  }
}

function runCli(args: string[]) {
  return spawnSync(process.execPath, [SCRIPT_PATH, ...args], {
    encoding: "utf8",
    timeout: 30000,
  });
}

function countOccurrences(text: string, needle: string): number {
  return text.split(needle).length - 1;
}

describe("sync-simplechat-vendor CLI", () => {
  let caseDir = "";
  let caseCounter = 0;

  beforeAll(() => {
    expect(
      fs.existsSync(path.join(UPSTREAM_ROOT, "package.json")),
    ).toBe(true);
    expect(fs.existsSync(path.join(UPSTREAM_ROOT, "LICENSE"))).toBe(true);
    expect(
      fs.existsSync(
        path.join(UPSTREAM_ROOT, "node_modules", "marked", "LICENSE.md"),
      ),
    ).toBe(true);
  });

  beforeEach(() => {
    caseCounter += 1;
    caseDir = path.join(
      CACHE_ROOT,
      `case-${process.pid}-${Date.now()}-${caseCounter}`,
    );
    fs.mkdirSync(caseDir, { recursive: true });
  });

  afterEach(() => {
    if (caseDir && caseDir.startsWith(CACHE_ROOT + path.sep)) {
      fs.rmSync(caseDir, { recursive: true, force: true });
    }
    try {
      fs.rmdirSync(CACHE_ROOT);
    } catch {
      // Other concurrent cases may still exist.
    }
  });

  test("exports pure helpers and respects Yarn-style '--' token filtering", () => {
    const scriptUrl = `file://${SCRIPT_PATH}`;
    const expr = [
      `import { parseArgs, computeDirty, mergeManifest, buildProvenanceBlock, updateReadmeProvenance } from ${JSON.stringify(scriptUrl)};`,
      "const opts = parseArgs(['--', '--source', '/tmp/sc-up']);",
      "const dirtyInfo = computeDirty(' M packages/element/src/styles.ts\\n M packages/core/src/a.ts\\n');",
      "const merged = mergeManifest({ version: '0.2.0' }, { dirty: true });",
      `const block = buildProvenanceBlock({ commit: '${SOURCE_COMMIT}', version: '0.2.0', dirty: false, jsSha256: 'a'.repeat(64), dtsSha256: 'b'.repeat(64) });`,
      "const once = updateReadmeProvenance('# Hi\\n', block);",
      "const twice = updateReadmeProvenance(once, block);",
      `process.stdout.write(JSON.stringify({ opts, dirtyInfo, merged, idempotent: once === twice, oneBlock: once.split(${JSON.stringify(BEGIN_MARK)}).length - 1 === 1 }));`,
    ].join("\n");
    const res = spawnSync(
      process.execPath,
      ["--input-type=module", "-e", expr],
      { encoding: "utf8", timeout: 15000 },
    );
    expect(res.status).toBe(0);
    const parsed = JSON.parse(res.stdout);
    expect(parsed.opts.source).toBe(path.resolve("/tmp/sc-up"));
    expect(parsed.opts.dist).toBeUndefined();
    expect(parsed.dirtyInfo).toEqual({
      dirty: true,
      dirtyFiles: [" M packages/core/src/a.ts"],
    });
    expect(parsed.merged).toEqual({
      version: "0.2.0",
      dirty: true,
      sourceRepo: "SimpleAI2026/SimpleChat",
    });
    expect(parsed.idempotent).toBe(true);
    expect(parsed.oneBlock).toBe(true);
  });

  test("--help exits 0, lists all flags, and writes no files", () => {
    const targetDir = path.join(caseDir, "should-not-exist");
    const res = runCli([
      "--help",
      "--target",
      targetDir,
      "--source",
      "/nonexistent-source",
    ]);
    expect(res.status).toBe(0);
    for (const flag of [
      "--source",
      "--dist",
      "--target",
      "--allow-dirty",
      "--license-source",
    ]) {
      expect(res.stdout).toContain(flag);
    }
    expect(fs.existsSync(targetDir)).toBe(false);
    expect(fs.readdirSync(caseDir)).toEqual([]);

    const yarnStyleHelp = runCli(["--", "--help"]);
    expect(yarnStyleHelp.status).toBe(0);
  });

  test("--source and --dist are mutually exclusive and unknown flags fail", () => {
    const distDir = path.join(caseDir, "dist");
    writeFixtureDist(distDir);
    const { targetDir } = makeTarget(caseDir);
    const targetBefore = makeTargetSnapshot(targetDir);
    const res = runCli([
      "--source",
      UPSTREAM_ROOT,
      "--dist",
      distDir,
      "--target",
      targetDir,
    ]);
    expect(res.status).not.toBe(0);
    expect(makeTargetSnapshot(targetDir)).toEqual(targetBefore);

    const unknownRes = runCli(["--unknown-flag"]);
    expect(unknownRes.status).not.toBe(0);
  });

  test("hash mismatch aborts before touching sentinel or existing target files", () => {
    const distDir = path.join(caseDir, "dist");
    writeFixtureDist(distDir);
    fs.appendFileSync(
      path.join(distDir, "simplechat.min.js"),
      Buffer.from("\n// tampered bytes\n", "utf8"),
    );
    const prepared = makeTarget(caseDir);

    const res = runCli([
      "--",
      "--dist",
      distDir,
      "--target",
      prepared.targetDir,
      "--allow-dirty",
      "--license-source",
      UPSTREAM_ROOT,
    ]);
    expect(res.status).not.toBe(0);
    expectTargetFilesUnchanged(prepared);

    writeFixtureDist(distDir);
    const manifestPath = path.join(distDir, "simplechat.manifest.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    manifest.files["simplechat.min.d.ts"] = "0".repeat(64);
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

    const res2 = runCli([
      "--dist",
      distDir,
      "--target",
      prepared.targetDir,
      "--allow-dirty",
      "--license-source",
      UPSTREAM_ROOT,
    ]);
    expect(res2.status).not.toBe(0);
    expectTargetFilesUnchanged(prepared);
  });

  test("d.ts non-self-contained or index.js export mismatch aborts without writes", () => {
    const distDir = path.join(caseDir, "dist");
    const fixture = writeFixtureDist(distDir);
    const badDts = Buffer.from(
      `import type { X } from "@simplechat/core";\n${fixture.dtsBuf.toString("utf8")}`,
      "utf8",
    );
    fs.writeFileSync(path.join(distDir, "simplechat.min.d.ts"), badDts);
    const newDtsHash = sha256Hex(badDts);
    const manifestPath = path.join(distDir, "simplechat.manifest.json");
    fixture.manifest.files["simplechat.min.d.ts"] = newDtsHash;
    fs.writeFileSync(manifestPath, JSON.stringify(fixture.manifest, null, 2));

    const preparedDts = makeTarget(path.join(caseDir, "a"));
    const resDts = runCli([
      "--dist",
      distDir,
      "--target",
      preparedDts.targetDir,
      "--allow-dirty",
      "--license-source",
      UPSTREAM_ROOT,
    ]);
    expect(resDts.status).not.toBe(0);
    expectTargetFilesUnchanged(preparedDts);

    writeFixtureDist(distDir);
    const preparedExports = makeTarget(path.join(caseDir, "b"), {
      indexNames: EXPECTED_EXPORTS.slice(0, 12),
    });
    const resExports = runCli([
      "--dist",
      distDir,
      "--target",
      preparedExports.targetDir,
      "--allow-dirty",
      "--license-source",
      UPSTREAM_ROOT,
    ]);
    expect(resExports.status).not.toBe(0);
    expectTargetFilesUnchanged(preparedExports);
  });

  test("dist inside node_modules/.cache is treated as non-git: refuses without --allow-dirty, records dirty:true with it", () => {
    expect(caseDir).toContain(`${path.sep}node_modules${path.sep}`);
    const distDir = path.join(caseDir, "dist");
    const fixture = writeFixtureDist(distDir);
    const prepared = makeTarget(path.join(caseDir, "strict"), {
      indexNames: null,
      readme: "# 手写说明\n保留这一行原文。\n",
    });

    const refused = runCli([
      "--dist",
      distDir,
      "--target",
      prepared.targetDir,
      "--license-source",
      UPSTREAM_ROOT,
    ]);
    expect(refused.status).not.toBe(0);
    expectTargetFilesUnchanged(prepared);

    const ok = runCli([
      "--dist",
      distDir,
      "--target",
      prepared.targetDir,
      "--allow-dirty",
      "--license-source",
      UPSTREAM_ROOT,
    ]);
    expect(ok.stderr).toBe("");
    expect(ok.status).toBe(0);

    const outJs = fs.readFileSync(
      path.join(prepared.targetDir, "simplechat.min.js"),
    );
    const outDts = fs.readFileSync(
      path.join(prepared.targetDir, "simplechat.min.d.ts"),
    );
    expect(outJs.equals(fixture.jsBuf)).toBe(true);
    expect(outDts.equals(fixture.dtsBuf)).toBe(true);

    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(prepared.targetDir, "simplechat.manifest.json"),
        "utf8",
      ),
    );
    expect(manifest.dirty).toBe(true);
    expect(manifest.sourceRepo).toBe("SimpleAI2026/SimpleChat");
    expect(manifest.sourceCommit).toBe(SOURCE_COMMIT);
    expect(manifest.version).toBe("0.2.0");
    expect(manifest.name).toBe("simplechat");
    expect(manifest.sha256).toBe(sha256Hex(fixture.jsBuf));
    expect(manifest.files["simplechat.min.js"]).toBe(sha256Hex(fixture.jsBuf));
    expect(manifest.files["simplechat.min.d.ts"]).toBe(sha256Hex(fixture.dtsBuf));

    expect(
      fs.readFileSync(path.join(prepared.targetDir, "index.d.ts"), "utf8"),
    ).toBe('export * from "./simplechat.min.js";\n');
    expect(
      fs.existsSync(path.join(prepared.targetDir, "index.js")),
    ).toBe(false);
    expect(
      fs.readFileSync(path.join(prepared.targetDir, "sentinel.bin")),
    ).toEqual(prepared.originals.get("sentinel.bin"));

    const licenses = fs.readFileSync(
      path.join(prepared.targetDir, "LICENSES.txt"),
      "utf8",
    );
    const upstreamLicense = fs.readFileSync(
      path.join(UPSTREAM_ROOT, "LICENSE"),
      "utf8",
    );
    const markedLicense = fs.readFileSync(
      path.join(UPSTREAM_ROOT, "node_modules", "marked", "LICENSE.md"),
      "utf8",
    );
    expect(licenses).toContain("Copyright (c) 2026 SimpleAI2026");
    expect(licenses).toContain(upstreamLicense.trim());
    expect(licenses).toContain(markedLicense.trim());
    expect(licenses).toContain("Copyright (c) 2018+, MarkedJS");
    expect(licenses).toContain("Copyright © 2004, John Gruber");
    expect(licenses).toContain("daringfireball.net");
  });

  test("README provenance appends once, preserves handwritten text verbatim, and stays idempotent", () => {
    const distDir = path.join(caseDir, "dist");
    writeFixtureDist(distDir);
    const originalHandwritten = "# 手写标题\n手写说明段落 A。\n手写说明段落 B。\n";
    const prepared = makeTarget(path.join(caseDir, "readme"), {
      readme: originalHandwritten,
    });
    const args = [
      "--dist",
      distDir,
      "--target",
      prepared.targetDir,
      "--allow-dirty",
      "--license-source",
      UPSTREAM_ROOT,
    ];

    expect(runCli(args).status).toBe(0);
    const readmePath = path.join(prepared.targetDir, "README.md");
    const run1 = fs.readFileSync(readmePath, "utf8");
    expect(run1.startsWith(originalHandwritten)).toBe(true);
    expect(countOccurrences(run1, BEGIN_MARK)).toBe(1);
    expect(countOccurrences(run1, END_MARK)).toBe(1);

    expect(runCli(args).status).toBe(0);
    const run2 = fs.readFileSync(readmePath, "utf8");
    expect(run2).toBe(run1);
    expect(run2.startsWith(originalHandwritten)).toBe(true);

    const prefixBeforeBegin = run1.slice(0, run1.indexOf(BEGIN_MARK));
    const withExtraHandwritten = run1.replace(
      prefixBeforeBegin,
      `${prefixBeforeBegin}新增的手写段落 C（标记外）。\n\n`,
    );
    fs.writeFileSync(readmePath, withExtraHandwritten);
    expect(runCli(args).status).toBe(0);
    const run3 = fs.readFileSync(readmePath, "utf8");
    expect(countOccurrences(run3, BEGIN_MARK)).toBe(1);
    expect(countOccurrences(run3, END_MARK)).toBe(1);
    expect(
      run3.slice(0, run3.indexOf(BEGIN_MARK)),
    ).toContain("新增的手写段落 C（标记外）。");
  });

  test("malformed README provenance markers fail pre-validation without replacing vendor files", () => {
    const distDir = path.join(caseDir, "dist");
    writeFixtureDist(distDir);

    const malformedCases: Array<[string, string]> = [
      ["only-begin", `# 标题\n${BEGIN_MARK}\n`],
      ["only-end", `# 标题\n${END_MARK}\n`],
      ["reversed", `${END_MARK}\n内容\n${BEGIN_MARK}\n`],
      [
        "duplicate",
        `${BEGIN_MARK}\nA\n${END_MARK}\n${BEGIN_MARK}\nB\n${END_MARK}\n`,
      ],
    ];

    for (const [label, readme] of malformedCases) {
      const prepared = makeTarget(path.join(caseDir, label), { readme });
      const res = runCli([
        "--dist",
        distDir,
        "--target",
        prepared.targetDir,
        "--allow-dirty",
        "--license-source",
        UPSTREAM_ROOT,
      ]);
      expect(res.status).not.toBe(0);
      expectTargetFilesUnchanged(prepared);
    }
  });
});

function makeTargetSnapshot(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of fs.readdirSync(dir).sort()) {
    out[name] = fs
      .readFileSync(path.join(dir, name))
      .toString("base64");
  }
  return out;
}
