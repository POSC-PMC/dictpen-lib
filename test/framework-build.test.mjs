import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, writeFile, readFile, rm, readdir } from "node:fs/promises";
import { join, resolve, relative, dirname, isAbsolute } from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const cli = resolve("dist/cli/index.js");
const require = createRequire(import.meta.url);
const compressingPath = require.resolve("compressing");
const compressing = require("compressing");
const appid = "8000000000000994";
const version = "2.3.4";
const json = (value) => JSON.stringify(value, null, 2);
const diagnostic = (result) =>
  `${result.error || ""}\n${result.stderr || ""}\n${result.stdout || ""}`;
async function put(path, value) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, value);
}
function git(cwd, ...args) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8", timeout: 20000 });
  assert.equal(result.status, 0, diagnostic(result));
  return result.stdout.trim();
}

async function fixture(t) {
  const testsRoot = resolve("build/tests");
  await mkdir(testsRoot, { recursive: true });
  const base = await mkdtemp(join(testsRoot, "framework app with spaces-"));
  t.after(async () => {
    const child = relative(testsRoot, base);
    assert.ok(
      child && !child.startsWith("..") && !child.includes("\\"),
      "cleanup stays inside the fixture directory",
    );
    await rm(base, { recursive: true, force: true, maxRetries: 3 });
  });
  const project = join(base, "project"),
    toolchain = join(project, "toolchain checkout");
  await put(
    join(project, "package.json"),
    json({ name: "framework-fixture", type: "module", appid, version }),
  );
  await put(join(project, ".gitignore"), "build/\ndist/\n");
  await put(join(project, "private.txt"), "not a build input");
  await put(
    join(project, "src/openfalcon.js"),
    'export const shared = "same application source"\n',
  );
  const sourceManifest = json({
    appName: "Framework fixture",
    appid: "org.fixture.original",
    version: "0.0.1",
    icon: "",
    openfalcon: { designHeight: 280, minApiLevel: 1, openSource: true },
  });
  await put(join(project, "manifest.openfalcon.json"), sourceManifest);
  await put(
    join(toolchain, "package.json"),
    json({ name: "openfalcon-sdk-monorepo", version: "0.1.0", type: "module" }),
  );
  git(toolchain, "init", "--quiet");
  git(toolchain, "add", "package.json");
  git(
    toolchain,
    "-c",
    "user.name=SDK Fixture",
    "-c",
    "user.email=fixture@example.invalid",
    "-c",
    "commit.gpgsign=false",
    "commit",
    "--quiet",
    "-m",
    "Local OpenFalcon fixture",
  );
  const revision = git(toolchain, "rev-parse", "HEAD");
  await put(
    join(toolchain, "node_modules/vite/package.json"),
    json({ name: "vite", version: "6.0.0", type: "module", main: "./index.js" }),
  );
  await put(
    join(toolchain, "node_modules/vite/index.js"),
    [
      "import fs from 'node:fs'",
      "import path from 'node:path'",
      "export async function build(config) {",
      "  const root = config.root, options = config.plugins[0].fixtureOptions",
      "  if (fs.existsSync(path.join(root, 'private.txt'))) throw Error('private fixture was staged')",
      "  const source = fs.readFileSync(path.resolve(root, options.entry), 'utf8')",
      "  if (source.includes('FAIL_BUILD')) throw Error('OpenFalcon fixture build failed')",
      "  const manifest = JSON.parse(fs.readFileSync(path.resolve(root, options.manifestPath), 'utf8'))",
      "  manifest.openfalcon.openSource = options.openSource",
      "  manifest.openfalcon.minApiLevel = options.minApiLevel",
      "  manifest.openfalcon.entry = 'of_app/app.js'",
      "  if (source.includes('WRONG_ID')) manifest.appid = '8000000000000888'",
      "  if (source.includes('WRONG_HEIGHT')) manifest.openfalcon.designHeight = 999",
      "  const out = config.build.outDir; fs.mkdirSync(path.join(out, 'of_app'), {recursive:true})",
      "  fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest))",
      "  fs.writeFileSync(path.join(out, 'app.js.bin'), Buffer.from([source.includes('BAD_BC1') ? 5 : 1,0,0]))",
      "  fs.writeFileSync(path.join(out, 'index.js.bin'), Buffer.from([1,0,0]))",
      "  if (options.openSource) fs.writeFileSync(path.join(out, 'of_app/app.js'), source)",
      "  else fs.writeFileSync(path.join(out, 'of_app/app.js.bin'), Buffer.from([source.includes('BAD_BC5') ? 4 : 5,0,0]))",
      "  if (source.includes('STALE_BIN')) fs.writeFileSync(path.join(out, 'of_app/old.js.bin'), Buffer.from([5,0]))",
      "  if (!options.openSource) {",
      "    fs.mkdirSync(path.join(out,'of_app/chunks'))",
      "    fs.writeFileSync(path.join(out,'of_app/chunks/page.js.bin'), Buffer.from(source.includes('EMPTY_CHUNK') ? [] : [source.includes('BAD_CHUNK') ? 1 : 5,0]))",
      "    if (source.includes('TAG_ONLY')) fs.writeFileSync(path.join(out,'of_app/chunks/page.js.bin'), Buffer.from([5]))",
      "  }",
      "  const sdk = JSON.parse(fs.readFileSync(path.join(root,'node_modules/dictpen-lib/package.json'),'utf8'))",
      "  fs.writeFileSync(path.join(out, 'fixture-observation.json'), JSON.stringify({source,manifest,exports:Object.keys(sdk.exports),node:process.version,privateStaged:fs.existsSync(path.join(root,'private.txt'))}))",
      "  const chunks = ['of_app/app.js']",
      "  if (!options.openSource) chunks.push('of_app/chunks/page.js')",
      "  if (source.includes('LOST_CHUNK')) chunks.push('of_app/chunks/lost.js')",
      "  return {output:chunks.map(fileName => ({type:'chunk',fileName}))}",
      "}",
    ].join("\n"),
  );
  await put(
    join(toolchain, "packages/vite-plugin/package.json"),
    json({
      name: "@openfalcon/vite-plugin",
      version: "0.1.0",
      type: "module",
      main: "./dist/index.js",
    }),
  );
  const compressor = `const c=require(${JSON.stringify(compressingPath)});c.zip.compressDir(process.argv[1],process.argv[2],{ignoreBase:true}).catch(e=>{console.error(e);process.exitCode=1})`;
  await put(
    join(toolchain, "packages/vite-plugin/dist/index.js"),
    [
      "import fs from 'node:fs'",
      "import path from 'node:path'",
      "import {spawnSync} from 'node:child_process'",
      'export function openfalcon(options) { return {name:"openfalcon-fixture",fixtureOptions:options} }',
      "export function packDirectoryToAmr(input, output) {",
      "  const fixture = JSON.parse(fs.readFileSync(path.join(input,'fixture-observation.json'),'utf8'))",
      "  if (fixture.source.includes('REPACK')) fs.writeFileSync(path.join(input,'of_app/chunks/page.js.bin'), Buffer.from([5,9]))",
      `  const result=spawnSync(process.execPath,['-e',${JSON.stringify(compressor)},input,output],{encoding:'utf8'})`,
      "  if(result.status!==0)throw Error(result.stderr || 'fixture packing failed')",
      "  if (fixture.source.includes('BAD_SEPARATOR')) {",
      "    const data = fs.readFileSync(output)",
      "    for (let i = data.indexOf('of_app/app.js'); i !== -1; i = data.indexOf('of_app/app.js', i+1)) data[i+6] = 92",
      "    fs.writeFileSync(output, data)",
      "  }",
      "  const manifest=JSON.parse(fs.readFileSync(path.join(input,'manifest.json'),'utf8'))",
      "  fs.writeFileSync(output+'.verify.json',JSON.stringify({ok:true,appId:manifest.appid,version:manifest.version,openSource:manifest.openfalcon.openSource,errors:[],warnings:[]}))",
      "  return {fileCount:4,byteSize:fs.statSync(output).size}",
      "}",
    ].join("\n"),
  );
  await put(
    join(toolchain, "packages/cli/package.json"),
    json({ name: "@openfalcon/cli", version: "0.1.0", type: "module" }),
  );
  await put(
    join(toolchain, "packages/cli/dist/verify-amr.js"),
    [
      "import fs from 'node:fs'",
      "export function verifyAmr(file){return JSON.parse(fs.readFileSync(file+'.verify.json','utf8'))}",
    ].join("\n"),
  );
  const profile = (overrides) => ({
    framework: "openfalcon",
    arch: "arm",
    toolchain: "toolchain checkout",
    toolchainRevision: revision,
    entry: "src/openfalcon.js",
    manifest: "manifest.openfalcon.json",
    openSource: true,
    minApiLevel: 1,
    ...overrides,
  });
  async function configure(targets, inputs = ["src", "manifest.openfalcon.json"]) {
    await put(
      join(project, "dictpen-lib.json"),
      json({ features: [], build: { targets, inputs } }),
    );
  }
  await configure({ ofArm: profile() });
  function run(...args) {
    return spawnSync(process.execPath, [cli, "build", project, ...args], {
      encoding: "utf8",
      timeout: 120000,
      env: {
        ...process.env,
        PENSDK_NODE18: join(base, "no-node18.exe"),
        PENSDK_AIOT_CLI: join(base, "no-aiot-cli.js"),
      },
    });
  }
  const output = (target, id = appid) => join(project, "dist/device", target, `${id}.2_3_4.amr`);
  async function unpack(target, id = appid) {
    const dest = join(base, `unpacked-${target}-${id}`);
    await compressing.zip.uncompress(output(target, id), dest);
    return dest;
  }
  return {
    base,
    project,
    toolchain,
    revision,
    sourceManifest,
    profile,
    configure,
    run,
    output,
    unpack,
  };
}

test("matrix rejects drift in shared inputs before publishing a second package", async (t) => {
  const f = await fixture(t);
  await f.configure({ first: f.profile(), second: f.profile() });
  const config = join(f.project, "dictpen-lib.json");
  const data = JSON.parse(await readFile(config, "utf8"));
  data.build.adapter = "change.cjs";
  await put(config, json(data));
  await put(
    join(f.project, "change.cjs"),
    `exports.prepare = ({project,target}) => {
    if (target === 'first') require('node:fs').appendFileSync(require('node:path').join(project,'src/openfalcon.js'), '// changed')
  }`,
  );
  const result = f.run("--all");
  assert.notEqual(result.status, 0, diagnostic(result));
  assert.match(diagnostic(result), /second: Shared build inputs changed/);
  assert.deepEqual(await readdir(join(f.project, "dist/device")), ["first"]);
});

test("matrix isolates appid and additional SDK exports without changing shared inputs", async (t) => {
  const f = await fixture(t),
    other = "8000000000000987";
  const path = join(f.project, "dictpen-lib.json");
  await f.configure({
    first: f.profile({ appid: other, extraFeatures: ["http"] }),
    second: f.profile(),
  });
  const config = JSON.parse(await readFile(path, "utf8"));
  config.features = ["core"];
  await put(path, json(config));
  const result = f.run("--all");
  assert.equal(result.status, 0, diagnostic(result));
  for (const [target, id, features] of [
    ["first", other, ["core", "http"]],
    ["second", appid, ["core"]],
  ]) {
    const report = JSON.parse(await readFile(f.output(target, id) + ".json", "utf8"));
    assert.equal(report.appid, id);
    assert.match(report.inputsSha256, /^[a-f0-9]{64}$/);
    assert.equal(
      report.inputsSha256,
      JSON.parse(await readFile(f.output("first", other) + ".json", "utf8")).inputsSha256,
    );
    assert.deepEqual(report.features, features);
    const observed = JSON.parse(
      await readFile(join(await f.unpack(target, id), "fixture-observation.json"), "utf8"),
    );
    assert.equal(observed.manifest.appid, id);
    assert.deepEqual(
      observed.exports,
      features.map((x) => "./" + x),
    );
  }
  assert.equal(await readFile(path, "utf8"), json(config));
  assert.equal(JSON.parse(await readFile(join(f.project, "package.json"), "utf8")).appid, appid);
  const override = f.run("--target", "first", "--appid", appid);
  assert.equal(override.status, 0, diagnostic(override));
  assert.equal(JSON.parse(await readFile(f.output("first") + ".json", "utf8")).appid, appid);
});

test("required JS override failure is isolated and successful receipt identifies exact entries", async (t) => {
  const f = await fixture(t);
  const options = { extraFeatures: ["core", "storage"], requiredJsOverrides: ["storage"] };
  await f.configure({
    typo: f.profile({ ...options, jsTarget: "a6pp" }),
    exact: f.profile({ ...options, jsTarget: "a6p" }),
  });
  const result = f.run("--all");
  assert.notEqual(result.status, 0);
  assert.match(diagnostic(result), /typo: Missing required JS override/);
  assert.deepEqual(await readdir(join(f.project, "dist/device")), ["exact"]);
  assert.deepEqual(JSON.parse(await readFile(f.output("exact") + ".json", "utf8")).jsEntries, {
    core: "core/universal/index.js",
    storage: "storage/a6p/index.js",
  });
});

test("bad target identity or extra features fail independently of valid targets", async (t) => {
  const f = await fixture(t);
  await f.configure({
    badId: f.profile({ appid: "../bad" }),
    badList: f.profile({ extraFeatures: null }),
    dup: f.profile({ extraFeatures: ["http", "http"] }),
    native: f.profile({ extraFeatures: ["helloworld"] }),
    good: f.profile(),
  });
  const result = f.run("--all");
  assert.notEqual(result.status, 0);
  for (const id of ["badId", "badList", "dup", "native"])
    assert.match(diagnostic(result), new RegExp(id + ":"));
  assert.deepEqual(await readdir(join(f.project, "dist/device")), ["good"]);
});

test("case-only target aliases cannot share a publication directory", async (t) => {
  const f = await fixture(t);
  await f.configure({ arm: f.profile(), ARM: f.profile() });
  const result = f.run("--target", "arm");
  assert.match(diagnostic(result), /colliding target/i);
  await assert.rejects(readdir(join(f.project, "dist/device")), { code: "ENOENT" });
});

test("OpenFalcon builds without Node18 or aiot-vue-cli and keeps source inputs private", async (t) => {
  const f = await fixture(t);
  const result = f.run("--target", "ofArm");
  assert.equal(result.status, 0, diagnostic(result));
  const report = JSON.parse(await readFile(f.output("ofArm") + ".json", "utf8"));
  assert.equal(report.framework, "openfalcon");
  assert.equal(report.target, "ofArm");
  assert.equal(report.arch, "arm");
  assert.equal(report.appid, appid);
  assert.equal(report.version, version);
  const root = await f.unpack("ofArm");
  const observed = JSON.parse(await readFile(join(root, "fixture-observation.json"), "utf8"));
  assert.equal(observed.manifest.appid, appid);
  assert.equal(observed.manifest.version, version);
  assert.equal(observed.privateStaged, false);
  assert.equal(Number(observed.node.match(/^v(\d+)/)[1]) >= 20, true);
  assert.equal(
    await readFile(join(f.project, "manifest.openfalcon.json"), "utf8"),
    f.sourceManifest,
  );
  assert.equal(await readFile(join(f.project, "private.txt"), "utf8"), "not a build input");
  assert.deepEqual(await readdir(join(f.project, "build")), []);
});

async function previousArtifact(f, target) {
  await put(f.output(target), "previous successful AMR");
  await put(f.output(target) + ".json", "previous successful report");
}
async function preservedArtifact(f, target) {
  assert.equal(await readFile(f.output(target), "utf8"), "previous successful AMR");
  assert.equal(await readFile(f.output(target) + ".json", "utf8"), "previous successful report");
}

test("matrix isolates extra inputs and design heights without changing shared sources", async (t) => {
  const f = await fixture(t);
  await put(join(f.project, "compact/entry.js"), "export default 'compact-only'");
  await put(join(f.project, "wide/entry.js"), "export default 'wide-only'");
  await f.configure({
    compact: f.profile({ extraInputs: ["compact"], entry: "compact/entry.js", designHeight: 172 }),
    wide: f.profile({ extraInputs: ["wide/entry.js"], entry: "wide/entry.js" }),
  });
  const config = join(f.project, "dictpen-lib.json");
  const data = JSON.parse(await readFile(config, "utf8"));
  data.build.adapter = "adapter.cjs";
  await put(config, json(data));
  await put(
    join(f.project, "adapter.cjs"),
    [
      "exports.prepare = ({root,target}) => {",
      "  const other = target === 'compact' ? 'wide' : 'compact'",
      "  if (require('fs').existsSync(require('path').join(root,other))) throw Error('cross-target leak')",
      "}",
    ].join("\n"),
  );
  const result = f.run("--all");
  assert.equal(result.status, 0, diagnostic(result));
  const receipts = [];
  for (const [target, height] of [
    ["compact", 172],
    ["wide", 280],
  ]) {
    const root = await f.unpack(target);
    const manifest = JSON.parse(await readFile(join(root, "manifest.json"), "utf8"));
    assert.equal(manifest.openfalcon.designHeight, height);
    assert.equal(
      await readFile(join(root, "of_app/app.js"), "utf8"),
      `export default '${target}-only'`,
    );
    const receipt = JSON.parse(await readFile(f.output(target) + ".json", "utf8"));
    assert.equal(receipt.tools.designHeight, height);
    assert.match(receipt.extraInputsSha256, /^[a-f0-9]{64}$/);
    receipts.push(receipt);
  }
  assert.equal(receipts[0].inputsSha256, receipts[1].inputsSha256);
  assert.notEqual(receipts[0].extraInputsSha256, receipts[1].extraInputsSha256);
  assert.equal(
    await readFile(join(f.project, "manifest.openfalcon.json"), "utf8"),
    f.sourceManifest,
  );
});

test("matrix rejects conflicting or reserved extra inputs before staging", async (t) => {
  const f = await fixture(t);
  const invalid = [
    ["src"],
    ["SRC/sub"],
    ["assets", "assets/img"],
    ["./dist"],
    ["libs"],
    ["Icons/a.js", "icons/b.js"],
    ["node_modules/pkg"],
    ["../other"],
    ["package.json"],
    [".git/config"],
    "assets",
  ];
  await f.configure(
    Object.fromEntries(invalid.map((extraInputs, i) => [`bad${i}`, f.profile({ extraInputs })])),
  );
  const result = f.run("--all");
  assert.notEqual(result.status, 0);
  for (const i of invalid.keys()) assert.match(result.stderr, new RegExp(`bad${i}: .*extraInputs`));
  await assert.rejects(readdir(join(f.project, "build")), { code: "ENOENT" });
});

test("OpenFalcon produces separate source and BC5 device reports from the same entry", async (t) => {
  const f = await fixture(t);
  await f.configure({
    sourceArm: f.profile(),
    bc5Arm64: f.profile({ arch: "aarch64", openSource: false, toolchain: f.toolchain }),
  });
  const result = f.run(
    "--all",
    "--node",
    join(f.base, "ignored-node18.exe"),
    "--falcon-cli",
    join(f.base, "ignored-aiot.js"),
  );
  assert.equal(result.status, 0, diagnostic(result));
  const hashes = [];
  for (const [target, arch, source] of [
    ["sourceArm", "arm", true],
    ["bc5Arm64", "aarch64", false],
  ]) {
    const report = JSON.parse(await readFile(f.output(target) + ".json", "utf8"));
    assert.equal(report.framework, "openfalcon");
    assert.equal(report.target, target);
    assert.equal(report.arch, arch);
    assert.equal(report.openSource, source);
    assert.equal(report.bytecode, source ? "source" : "bc5");
    assert.equal(report.tools.compilerRevision, f.revision);
    assert.match(report.sha256, /^[a-f0-9]{64}$/);
    hashes.push(report.sha256);
    const root = await f.unpack(target);
    assert.equal((await readFile(join(root, "app.js.bin")))[0], 1);
    assert.equal((await readFile(join(root, "index.js.bin")))[0], 1);
    if (source)
      assert.match(await readFile(join(root, "of_app/app.js"), "utf8"), /same application source/);
    else {
      assert.equal((await readFile(join(root, "of_app/app.js.bin")))[0], 5);
      assert.equal((await readFile(join(root, "of_app/chunks/page.js.bin")))[0], 5);
      await assert.rejects(readFile(join(root, "of_app/app.js")), { code: "ENOENT" });
    }
  }
  assert.notEqual(hashes[0], hashes[1]);
  assert.equal(
    await readFile(join(f.project, "manifest.openfalcon.json"), "utf8"),
    f.sourceManifest,
  );
});

test("OpenFalcon test appid overrides only staged package and manifest identity", async (t) => {
  const f = await fixture(t),
    override = "8000000000000993";
  const result = f.run("--target", "ofArm", "--appid", override);
  assert.equal(result.status, 0, diagnostic(result));
  const report = JSON.parse(await readFile(f.output("ofArm", override) + ".json", "utf8"));
  const root = await f.unpack("ofArm", override);
  const manifest = JSON.parse(await readFile(join(root, "manifest.json"), "utf8"));
  assert.equal(report.appid, override);
  assert.equal(manifest.appid, override);
  assert.equal(manifest.version, version);
  assert.equal(JSON.parse(await readFile(join(f.project, "package.json"), "utf8")).appid, appid);
  assert.equal(
    await readFile(join(f.project, "manifest.openfalcon.json"), "utf8"),
    f.sourceManifest,
  );
});

test("unknown frameworks fail before staging or resolving Falcon tools", async (t) => {
  const f = await fixture(t);
  await f.configure({ unknown: f.profile({ framework: "unrecognized-framework" }) });
  const result = f.run("--target", "unknown");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /unknown framework/i);
  assert.doesNotMatch(result.stderr, /Node unavailable|Node 18|compiler not found/);
  await assert.rejects(readdir(join(f.project, "build")), { code: "ENOENT" });
});

for (const scenario of [
  {
    name: "pinned revision mismatch",
    profile: { toolchainRevision: "0".repeat(40) },
    error: /revision mismatch/i,
  },
  {
    name: "nested checkout borrowing a parent revision",
    profile: { toolchain: "toolchain checkout/packages" },
    error: /revision mismatch/i,
  },
  {
    name: "manifest path traversal",
    profile: { manifest: "../outside-manifest.json" },
    error: /manifest.*path/i,
  },
  {
    name: "invalid BC5 output",
    profile: { openSource: false },
    source: "// BAD_BC5",
    error: /BC5/,
  },
  {
    name: "empty nested chunk",
    profile: { openSource: false },
    source: "// EMPTY_CHUNK",
    error: /BC5.*chunks\/page/,
  },
  {
    name: "wrong nested chunk tag",
    profile: { openSource: false },
    source: "// BAD_CHUNK",
    error: /BC5.*chunks\/page/,
  },
  { name: "invalid BC1 fallback", source: "// BAD_BC1", error: /BC1/ },
  { name: "stale bytecode in source mode", source: "// STALE_BIN", error: /old.js.bin/ },
  {
    name: "noncanonical ZIP path",
    source: "// BAD_SEPARATOR",
    error: /invalid characters|archive entry/i,
  },
  {
    name: "tag-only BC5 chunk",
    profile: { openSource: false },
    source: "// TAG_ONLY",
    error: /BC5.*chunks/,
  },
  {
    name: "changed archive chunk",
    profile: { openSource: false },
    source: "// REPACK",
    error: /archive.*chunks/i,
  },
  { name: "missing source chunk", source: "// LOST_CHUNK", error: /missing.*lost\.js/i },
  {
    name: "missing BC5 chunk",
    profile: { openSource: false },
    source: "// LOST_CHUNK",
    error: /missing.*lost\.js\.bin/i,
  },
  { name: "wrong compiled identity", source: "// WRONG_ID", error: /identity|source policy/i },
  { name: "wrong compiled design height", source: "// WRONG_HEIGHT", error: /designHeight/i },
  { name: "invalid target design height", profile: { designHeight: 0 }, error: /designHeight/i },
  { name: "compiler failure", source: "// FAIL_BUILD", error: /OpenFalcon fixture build failed/ },
  {
    name: "missing explicit display height",
    manifest: { appName: "invalid", openfalcon: {} },
    error: /designHeight/,
  },
  {
    name: "unsupported runtime",
    manifest: { appName: "invalid", openfalcon: { designHeight: 280, runtime: "flutter" } },
    error: /runtime/i,
  },
  {
    name: "invalid source manifest API level",
    manifest: {
      appName: "invalid",
      openfalcon: { designHeight: 280, minApiLevel: "not-a-number" },
    },
    error: /minApiLevel|API level/i,
  },
  {
    name: "source manifest icon path traversal",
    manifest: {
      appName: "invalid",
      icon: "../outside.png",
      openfalcon: { designHeight: 280, minApiLevel: 1 },
    },
    error: /icon.*path/i,
  },
]) {
  test(`OpenFalcon ${scenario.name} preserves both previous artifact and report`, async (t) => {
    const f = await fixture(t);
    await f.configure({ ofArm: f.profile(scenario.profile) });
    if (scenario.source) await put(join(f.project, "src/openfalcon.js"), scenario.source);
    if (scenario.manifest)
      await put(join(f.project, "manifest.openfalcon.json"), json(scenario.manifest));
    await previousArtifact(f, "ofArm");
    const result = f.run("--target", "ofArm");
    assert.notEqual(result.status, 0, diagnostic(result));
    assert.match(result.stderr, scenario.error);
    await preservedArtifact(f, "ofArm");
  });
}

for (const position of ["before", "after"]) {
  test(`OpenFalcon --all isolates a compiler failure ${position} other device targets`, async (t) => {
    const f = await fixture(t);
    await put(join(f.project, "src/fail.js"), "// FAIL_BUILD");
    const good = {
      goodSource: f.profile(),
      goodBytecode: f.profile({ openSource: false, arch: "aarch64" }),
    };
    const bad = { bad: f.profile({ entry: "src/fail.js" }) };
    await f.configure(position === "before" ? { ...bad, ...good } : { ...good, ...bad });
    await previousArtifact(f, "bad");
    const result = f.run("--all");
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /OpenFalcon fixture build failed/);
    for (const target of Object.keys(good)) {
      const report = JSON.parse(await readFile(f.output(target) + ".json", "utf8"));
      assert.equal(report.target, target);
      assert.equal(report.framework, "openfalcon");
    }
    await preservedArtifact(f, "bad");
  });
  test(`OpenFalcon --all isolates an invalid target profile ${position} a valid one`, async (t) => {
    const f = await fixture(t);
    const good = { good: f.profile() },
      bad = { bad: f.profile({ manifest: "../outside.json" }) };
    await f.configure(position === "before" ? { ...bad, ...good } : { ...good, ...bad });
    await previousArtifact(f, "bad");
    const result = f.run("--all");
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /manifest.*path/i);
    assert.equal(
      JSON.parse(await readFile(f.output("good") + ".json", "utf8")).framework,
      "openfalcon",
    );
    await preservedArtifact(f, "bad");
  });
}

for (const part of ["root", "plugin"]) {
  test(`OpenFalcon refuses incompatible ${part} toolchain package versions`, async (t) => {
    const f = await fixture(t);
    const path =
      part === "root"
        ? join(f.toolchain, "package.json")
        : join(f.toolchain, "packages/vite-plugin/package.json");
    const pkg = JSON.parse(await readFile(path, "utf8"));
    await put(path, json({ ...pkg, version: "9.9.9" }));
    let revision = f.revision;
    if (part === "root") {
      git(f.toolchain, "add", "package.json");
      git(
        f.toolchain,
        "-c",
        "user.name=SDK Fixture",
        "-c",
        "user.email=fixture@example.invalid",
        "-c",
        "commit.gpgsign=false",
        "commit",
        "--quiet",
        "-m",
        "Incompatible version fixture",
      );
      revision = git(f.toolchain, "rev-parse", "HEAD");
    }
    await f.configure({ ofArm: f.profile({ toolchainRevision: revision }) });
    const result = f.run("--target", "ofArm");
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /supported OpenFalcon toolchain|SDK\/plugin/i);
    await assert.rejects(readFile(f.output("ofArm")), { code: "ENOENT" });
  });
}

async function falconFixture(f) {
  const root = join(f.base, "falcon compiler");
  await put(join(root, "package.json"), json({ name: "aiot-vue-cli", version: "1.0.32" }));
  await put(join(root, "src/cli.js"), 'throw Error("do not invoke telemetry CLI")');
  await put(
    join(root, "src/libs/appinfo.js"),
    "let root;exports.init=async value=>{root=value;return true};exports.getAppRoot=()=>root;exports.getFalconBuildDir=()=>require('path').join(root,'.falcon_');exports.getAppPackageInfo=()=>require(require('path').join(root,'package.json'))",
  );
  await put(join(root, "src/libs/share.js"), "exports.internalModules=[]");
  await put(
    join(root, "src/steps/build.js"),
    "module.exports=async()=>{const f=require('fs'),p=require('path'),i=require('../libs/appinfo');if(f.existsSync(p.join(i.getAppRoot(),'private.txt')))throw Error('private input');f.writeFileSync(p.join(i.getFalconBuildDir(),'app.js'),'compiled')}",
  );
  await put(
    join(root, "src/steps/qjsc.js"),
    "module.exports=async()=>{const f=require('fs'),p=require('path'),i=require('../libs/appinfo');if(i.getAppPackageInfo().dictpenTarget==='badFalcon')throw Error('Falcon fixture build failed');f.writeFileSync(p.join(i.getFalconBuildDir(),'app.js.bin'),'fixture bytecode');f.unlinkSync(p.join(i.getFalconBuildDir(),'app.js'))}",
  );
  await put(
    join(root, "src/steps/manifest.js"),
    "exports.generate=async()=>{const f=require('fs'),p=require('path'),c=require('crypto'),i=require('../libs/appinfo'),pkg=i.getAppPackageInfo(),data=f.readFileSync(p.join(i.getFalconBuildDir(),'app.js.bin'));f.writeFileSync(p.join(i.getFalconBuildDir(),'manifest.json'),JSON.stringify({appid:pkg.appid,version:pkg.version,cert:{'app.js.bin':{size:data.length,md5:c.createHash('md5').update(data).digest('hex')}}}))}",
  );
  return join(root, "src/cli.js");
}

test("pinned Falcon bundles selected SDK entries instead of treating them as native externals", async (t) => {
  const f = await fixture(t);
  const toolchain = dirname(dirname(await falconFixture(f)));
  const info = join(toolchain, "src/libs/appinfo.js"),
    build = join(toolchain, "src/steps/build.js");
  await put(
    info,
    (await readFile(info, "utf8")) +
      `
    const meta={options:{alias:{custom:'src/custom.js'}}}; exports.getAppMeta=()=>meta
    const target=process.env.DICTPEN_TARGET
    if(target==='external')meta.options.external=['dictpen-lib/core']
    if(target==='conflict')meta.options.alias['dictpen-lib/storage']='fake.js'`,
  );
  await put(
    build,
    (await readFile(build, "utf8")) +
      `
    const original=module.exports
    module.exports=async()=>{
      const info=require('../libs/appinfo'), alias=info.getAppMeta().options.alias
      const target=info.getAppPackageInfo().dictpenTarget
      if(target==='unselected') require('../libs/share').internalModules=['dictpen-lib/media']
      else if(alias.custom!=='src/custom.js'||alias['dictpen-lib/storage']!=='node_modules/dictpen-lib/features/storage/a6p/index.js'||alias['dictpen-lib/media']) throw Error('incorrect SDK alias')
      const embedded=JSON.parse(JSON.stringify(info.getAppMeta()))
      if(embedded.options.alias.custom!=='src/custom.js'||Object.keys(embedded.options.alias).length!==1) throw Error('build aliases leaked into App.meta')
      return original()
    }`,
  );
  git(toolchain, "init", "--quiet");
  git(toolchain, "add", ".");
  git(
    toolchain,
    "-c",
    "user.name=SDK Fixture",
    "-c",
    "user.email=fixture@example.invalid",
    "-c",
    "commit.gpgsign=false",
    "commit",
    "--quiet",
    "-m",
    "Resolver fixture",
  );
  const profile = {
    arch: "arm",
    quickjs: "20200705",
    bigNum: false,
    toolchain,
    toolchainRevision: git(toolchain, "rev-parse", "HEAD"),
    jsTarget: "a6p",
    extraFeatures: ["storage"],
    requiredJsOverrides: ["storage"],
  };
  await put(
    join(f.project, "src/app.json"),
    json({ pages: { index: "pages/index.vue" }, options: { alias: { custom: "src/custom.js" } } }),
  );
  await f.configure({
    unselected: profile,
    external: profile,
    conflict: profile,
    selected: profile,
  });
  await previousArtifact(f, "unselected");
  const result = f.run("--all");
  assert.notEqual(result.status, 0, diagnostic(result));
  assert.doesNotMatch(diagnostic(result), /aliases leaked/);
  assert.match(diagnostic(result), /Unresolved SDK import: dictpen-lib\/media/);
  assert.equal(diagnostic(result).match(/Conflicting Falcon alias or external/g)?.length, 2);
  await preservedArtifact(f, "unselected");
  assert.ok((await readFile(f.output("selected"))).length > 0);
});

test("pinned Falcon checkout uses current Node and explicit TS without affecting legacy selection", async (t) => {
  const f = await fixture(t);
  const toolchain = dirname(dirname(await falconFixture(f)));
  const build = join(toolchain, "src/steps/build.js");
  await put(
    build,
    (await readFile(build, "utf8")).replace(
      "async()=>{",
      'async(opt)=>{if(opt.ts!==true)throw Error("missing ts");',
    ),
  );
  git(toolchain, "init", "--quiet");
  git(toolchain, "add", ".");
  git(
    toolchain,
    "-c",
    "user.name=SDK Fixture",
    "-c",
    "user.email=fixture@example.invalid",
    "-c",
    "commit.gpgsign=false",
    "commit",
    "--quiet",
    "-m",
    "Compiler fixture",
  );
  const toolchainRevision = git(toolchain, "rev-parse", "HEAD");
  const profile = {
    arch: "arm",
    quickjs: "20200705",
    bigNum: false,
    toolchain,
    toolchainRevision,
    typescript: true,
  };
  await f.configure({
    modern: profile,
    wrong: { ...profile, toolchainRevision: "0".repeat(40) },
    loose: { ...profile, toolchainRevision: undefined },
    badTS: { ...profile, typescript: "false" },
  });
  const result = f.run("--all");
  assert.notEqual(result.status, 0);
  assert.match(diagnostic(result), /wrong: Falcon toolchain revision mismatch/);
  assert.match(diagnostic(result), /loose: Invalid Falcon toolchain/);
  assert.match(diagnostic(result), /badTS: Invalid Falcon toolchain/);
  assert.deepEqual(await readdir(join(f.project, "dist/device")), ["modern"]);
  const { tools } = JSON.parse(await readFile(f.output("modern") + ".json", "utf8"));
  assert.equal(tools.node, process.version);
  assert.equal(tools.revision, toolchainRevision);
  assert.equal(tools.typescript, true);
  const config = join(f.project, "dictpen-lib.json");
  const data = JSON.parse(await readFile(config, "utf8"));
  data.build.adapter = "prepare.cjs";
  data.build.targets = { changed: profile };
  await put(config, json(data));
  await put(
    join(f.project, "prepare.cjs"),
    `exports.prepare = ({falcon}) => {
    require('node:fs').appendFileSync(require('node:path').join(falcon,'src/steps/build.js'), '// changed')
  }`,
  );
  const changed = f.run("--all");
  assert.notEqual(changed.status, 0, diagnostic(changed));
  assert.match(diagnostic(changed), /clean Falcon toolchain checkout/);
  await assert.rejects(readFile(f.output("changed")), { code: "ENOENT" });
});

test(
  "Falcon resolves a project-independent relative Node18 path before changing worker cwd",
  { skip: !process.env.PENSDK_NODE18 },
  async (t) => {
    const f = await fixture(t),
      falconCli = await falconFixture(f);
    await f.configure({ falcon: { arch: "arm", quickjs: "20200705", bigNum: false } });
    const relativeNode = relative(process.cwd(), resolve(process.env.PENSDK_NODE18));
    if (isAbsolute(relativeNode))
      return t.skip("Node18 on another drive cannot form a relative path");
    assert.ok(relativeNode, "Node18 names a file relative to the SDK working directory");
    const result = f.run("--target", "falcon", "--node", relativeNode, "--falcon-cli", falconCli);
    assert.equal(result.status, 0, diagnostic(result));
    const report = JSON.parse(await readFile(f.output("falcon") + ".json", "utf8"));
    assert.equal(report.framework, "falcon");
    assert.equal(report.target, "falcon");
  },
);

for (const [failure, position] of [
  ["openfalcon", "before"],
  ["openfalcon", "after"],
  ["falcon", "before"],
  ["falcon", "after"],
]) {
  test(
    `mixed --all isolates ${failure} failure ${position} the successful frameworks`,
    { skip: !process.env.PENSDK_NODE18 },
    async (t) => {
      const f = await fixture(t),
        falconCli = await falconFixture(f);
      await put(join(f.project, "src/fail.js"), "// FAIL_BUILD");
      const falcon = { arch: "arm", quickjs: "20200705", bigNum: false };
      const good = { goodFalcon: falcon, goodOf: f.profile() };
      const badTarget = failure === "openfalcon" ? "badOf" : "badFalcon";
      const bad = {
        [badTarget]:
          failure === "openfalcon"
            ? f.profile({ entry: "src/fail.js" })
            : { ...falcon, framework: "falcon" },
      };
      await f.configure(position === "before" ? { ...bad, ...good } : { ...good, ...bad });
      await previousArtifact(f, badTarget);
      const result = f.run("--all", "--node", process.env.PENSDK_NODE18, "--falcon-cli", falconCli);
      assert.notEqual(result.status, 0);
      assert.match(
        result.stderr,
        failure === "openfalcon"
          ? /OpenFalcon fixture build failed/
          : /Falcon fixture build failed/,
      );
      assert.equal(
        JSON.parse(await readFile(f.output("goodFalcon") + ".json", "utf8")).framework,
        "falcon",
      );
      assert.equal(
        JSON.parse(await readFile(f.output("goodOf") + ".json", "utf8")).framework,
        "openfalcon",
      );
      await preservedArtifact(f, badTarget);
    },
  );
}
