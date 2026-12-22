import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, cp, rm, readdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { resolve, join, dirname, relative, isAbsolute, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const workspace = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const moduleUrl = new URL(
  process.env.PENSDK_STAGE_SDK_MODULE || "../dist/cli/stage-sdk.js",
  import.meta.url,
);
const sdkRoot = resolve(dirname(fileURLToPath(moduleUrl)), "../..");
const sourceFeatures = join(sdkRoot, "dist/features");
const stageModule = await import(moduleUrl.href).catch((error) => {
  if (error.code === "ERR_MODULE_NOT_FOUND" && error.url === moduleUrl.href) return {};
  throw error;
});
// The isolated compiler output keeps the same dist/cli -> SDK root relationship.
if (sdkRoot !== workspace) {
  const inside = relative(join(workspace, "build/tests"), sdkRoot);
  assert.ok(
    inside && !inside.startsWith("..") && !isAbsolute(inside),
    "isolated SDK host stays under ignored build/tests",
  );
  await mkdir(join(sdkRoot, "dist"), { recursive: true });
  await cp(join(workspace, "dist/features"), sourceFeatures, { recursive: true });
  for (const name of await readdir(sourceFeatures)) {
    await mkdir(join(sdkRoot, "features", name), { recursive: true });
    await cp(
      join(workspace, "features", name, "feature.json"),
      join(sdkRoot, "features", name, "feature.json"),
    );
  }
}
async function stage(root, features, target) {
  assert.equal(typeof stageModule.stageSDK, "function", "SDK staging factory exists");
  return stageModule.stageSDK(root, features, target);
}
async function fixture(t) {
  const testsRoot = join(workspace, "build/tests");
  await mkdir(testsRoot, { recursive: true });
  const root = await mkdtemp(join(testsRoot, "stage sdk app with spaces-"));
  t.after(async () => {
    const child = relative(testsRoot, root);
    assert.ok(child && !child.startsWith("..") && !isAbsolute(child));
    await rm(root, { recursive: true, force: true, maxRetries: 3 });
  });
  await writeFile(join(root, "package.json"), '{"type":"module"}');
  await writeFile(join(root, "sentinel.txt"), "consumer source remains intact");
  return root;
}
function runSource(root, source) {
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: root,
    encoding: "utf8",
    timeout: 20000,
  });
  assert.equal(result.status, 0, `${result.error || ""}\n${result.stderr}\n${result.stdout}`);
  return JSON.parse(result.stdout);
}
async function packageInfo(root) {
  return JSON.parse(await readFile(join(root, "node_modules/dictpen-lib/package.json"), "utf8"));
}
async function files(root, prefix = "") {
  const result = [];
  for (const entry of await readdir(join(root, prefix), { withFileTypes: true })) {
    const path = join(prefix, entry.name);
    if (entry.isDirectory()) result.push(...(await files(root, path)));
    else result.push(path);
  }
  return result.sort();
}

test("required device entries forbid fallback or unselected features before staging", async (t) => {
  const root = await fixture(t);
  for (const [target, required] of [
    ["a6pp", ["storage"]],
    ["x7p", ["storage"]],
    ["a6p", ["core"]],
    ["universal", ["storage"]],
    ["A6P", ["storage"]],
    ["a6p", null],
    ["a6p", ["storage", "storage"]],
  ]) {
    await assert.rejects(stageModule.stageSDK(root, ["storage"], target, required), /required JS/i);
    assert.equal((await readdir(root)).includes("node_modules"), false);
  }
});

test("resolved device entries distinguish an exact override from a shared module", async (t) => {
  const entries = await stageModule.stageSDK(await fixture(t), ["core", "storage"], "a6p", [
    "storage",
  ]);
  assert.deepEqual(entries, { core: "core/universal/index.js", storage: "storage/a6p/index.js" });
});

test("the same core consumer selects x7p and universal exports independently", async (t) => {
  const targetRoot = await fixture(t),
    universalRoot = await fixture(t);
  const consumer =
    "import * as core from 'dictpen-lib/core'; console.log(JSON.stringify({targetId:core.targetId ?? null,hasTarget:Object.hasOwn(core,'targetId'),factory:typeof core.createPenSDK}))";
  await stage(targetRoot, ["core"], "x7p");
  await stage(universalRoot, ["core"]);
  assert.deepEqual(runSource(targetRoot, consumer), {
    targetId: "x7p",
    hasTarget: true,
    factory: "function",
  });
  assert.deepEqual(runSource(universalRoot, consumer), {
    targetId: null,
    hasTarget: false,
    factory: "function",
  });
  assert.equal(
    (await packageInfo(targetRoot)).exports["./core"].import,
    "./features/core/x7p/index.js",
  );
  assert.equal(
    (await packageInfo(universalRoot)).exports["./core"].import,
    "./features/core/universal/index.js",
  );
});

test("storage uses a6p object protocol and falls back to universal for x7p", async (t) => {
  const device = await fixture(t),
    fallback = await fixture(t);
  const consumer =
    "import * as storage from 'dictpen-lib/storage'; console.log(JSON.stringify({targetId:storage.targetId ?? null,protocol:storage.protocol ?? null,factory:typeof storage.createData}))";
  await stage(device, ["storage"], "a6p");
  await stage(fallback, ["storage"], "x7p");
  assert.deepEqual(runSource(device, consumer), {
    targetId: "a6p",
    protocol: "falcon-object",
    factory: "function",
  });
  assert.deepEqual(runSource(fallback, consumer), {
    targetId: null,
    protocol: null,
    factory: "function",
  });
  const info = await packageInfo(device);
  assert.equal(info.exports["./storage"].types, "./features/storage/a6p/index.d.ts");
});

test("root-only features get exact default/import/type exports without executing native code", async (t) => {
  const root = await fixture(t);
  await stage(root, ["helloworld"], "x7p");
  const pkg = await packageInfo(root);
  assert.equal(pkg.name, "dictpen-lib");
  assert.equal(pkg.type, "module");
  assert.deepEqual(pkg.exports, {
    "./helloworld": {
      types: "./features/helloworld/index.d.ts",
      import: "./features/helloworld/index.js",
      default: "./features/helloworld/index.js",
    },
  });
  const fromConsumer = createRequire(join(root, "consumer.cjs"));
  assert.equal(
    fromConsumer.resolve("dictpen-lib/helloworld"),
    join(root, "node_modules/dictpen-lib/features/helloworld/index.js"),
  );
});

test("staging retains device relative imports, omits host features and exposes only selected features", async (t) => {
  const root = await fixture(t);
  const before = await readFile(join(sourceFeatures, "core/universal/errors.js"));
  await stage(root, ["storage"], "a6p");
  const copied = join(root, "node_modules/dictpen-lib/features");
  const host = new Set(["miniapp-device", "stock-deploy"]);
  assert.deepEqual(
    await files(copied),
    (await files(sourceFeatures)).filter((name) => !host.has(name.split(sep)[0])),
  );
  assert.deepEqual(await readFile(join(copied, "core/universal/errors.js")), before);
  assert.deepEqual(Object.keys((await packageInfo(root)).exports), ["./storage"]);
  const result = runSource(
    root,
    "import {createData} from 'dictpen-lib/storage';const denied=[];for(const name of ['dictpen-lib/core','dictpen-lib/http','dictpen-lib/features/core/universal/index.js']){try{await import(name);denied.push('unexpected success')}catch(error){denied.push(error.code)}}console.log(JSON.stringify({factory:typeof createData,denied}))",
  );
  assert.deepEqual(result, {
    factory: "function",
    denied: Array(3).fill("ERR_PACKAGE_PATH_NOT_EXPORTED"),
  });
  assert.deepEqual(await readFile(join(sourceFeatures, "core/universal/errors.js")), before);
  assert.equal(
    await readFile(join(root, "sentinel.txt"), "utf8"),
    "consumer source remains intact",
  );
});

test("network retains the HTTP UTF-8 dependency without opening its public import", async (t) => {
  const root = await fixture(t);
  await stage(root, ["network"], "x7p");
  assert.deepEqual(Object.keys((await packageInfo(root)).exports), ["./network"]);
  await readFile(join(root, "node_modules/dictpen-lib/features/http/universal/utf8.js"));
  await readFile(join(root, "node_modules/dictpen-lib/features/network/websocket.js"));
});

test("optional device entry selection is case-sensitive on every filesystem", async (t) => {
  const root = await fixture(t);
  const entries = await stage(root, ["storage"], "A6P");
  assert.equal(entries.storage, "storage/universal/index.js");
  assert.equal(
    (await packageInfo(root)).exports["./storage"].import,
    "./features/storage/universal/index.js",
  );
});

test("valid target names with no platform entry fall back to universal", async (t) => {
  const root = await fixture(t);
  await stage(root, ["core"], "other-device");
  assert.equal(
    (await packageInfo(root)).exports["./core"].default,
    "./features/core/universal/index.js",
  );
});

test("every input is validated before creating node_modules or changing consumer files", async (t) => {
  for (const [features, target, reason] of [
    [["core"], "../x7p", /target/i],
    [["core"], "x/y", /target/i],
    [["core"], "x\\y", /target/i],
    [["core"], "", /target/i],
    [["core"], null, /target/i],
    [["core"], 7, /target/i],
    [["core", "missing-feature"], "universal", /feature/i],
    [["core", "Core"], "universal", /feature/i],
    [["core", "../storage"], "universal", /feature/i],
    [["core", ""], "universal", /feature/i],
    [["core", "core"], "universal", /duplicate/i],
    [["core", null], "universal", /feature/i],
    [null, "universal", /feature/i],
    ["core", "universal", /feature/i],
  ]) {
    const root = await fixture(t);
    const before = await readFile(join(root, "package.json"), "utf8");
    await assert.rejects(stage(root, features, target), reason);
    await assert.rejects(readdir(join(root, "node_modules")), { code: "ENOENT" });
    assert.equal(await readFile(join(root, "package.json"), "utf8"), before);
  }
});

test("empty selections expose no bare feature import without copying the dependency tree", async (t) => {
  const root = await fixture(t);
  await stage(root, [], "universal");
  assert.deepEqual((await packageInfo(root)).exports, {});
  await assert.rejects(readdir(join(root, "node_modules/dictpen-lib/features")), {
    code: "ENOENT",
  });
  assert.deepEqual(
    runSource(
      root,
      "try{await import('dictpen-lib/core');console.log(JSON.stringify('unexpected success'))}catch(error){console.log(JSON.stringify(error.code))}",
    ),
    "ERR_PACKAGE_PATH_NOT_EXPORTED",
  );
});

test("all staging packages remain in Git-ignored test directories", async (t) => {
  const root = await fixture(t);
  await stage(root, ["core"], "x7p");
  const destination = join(root, "node_modules/dictpen-lib/package.json");
  const result = spawnSync("git", ["check-ignore", "--quiet", destination], { cwd: workspace });
  assert.equal(result.status, 0);
  assert.ok(destination.startsWith(join(workspace, "build/tests") + sep));
});
