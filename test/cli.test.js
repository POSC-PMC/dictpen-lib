import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmod, cp, mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "dictpen-cli-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const pkg = join(root, "package");
  const project = join(root, "project");
  await mkdir(join(pkg, "dist", "features", "helloworld"), { recursive: true });
  await mkdir(join(pkg, "dist", "native", "cvi"), { recursive: true });
  await mkdir(project);
  await mkdir(join(pkg, "features/helloworld"), { recursive: true });
  await writeFile(join(pkg, "features/helloworld/feature.json"), '{"native":true}');
  await cp(resolve("dist/cli"), join(pkg, "dist", "cli"), { recursive: true });
  await chmod(join(pkg, "dist", "cli", "index.js"), 0o755);
  await writeFile(join(pkg, "package.json"), '{"type":"module"}');
  await symlink(
    createRequire(import.meta.url)
      .resolve.paths("commander")
      .find(
        (dir) => existsSync(join(dir, "commander")) && existsSync(join(dir, "@inquirer/prompts")),
      ) ?? resolve("node_modules"),
    join(pkg, "node_modules"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await writeFile(
    join(pkg, "dist", "native", "cvi", "libjsapi_dictpenlib_helloworld.so"),
    "native",
  );
  const run = (...args) =>
    spawnSync(process.execPath, [join(pkg, "dist", "cli", "index.js"), ...args], {
      cwd: project,
      encoding: "utf8",
    });
  return { project, pkg, run };
}

test("CLI entry runs through Node on Windows and as an executable on POSIX", async (t) => {
  const { project, pkg } = await fixture(t);
  const executable = join(pkg, "dist", "cli", "index.js");
  const result = spawnSync(
    process.platform === "win32" ? process.execPath : executable,
    [
      ...(process.platform === "win32" ? [executable] : []),
      "configure",
      "--features",
      "helloworld",
    ],
    {
      cwd: project,
      encoding: "utf8",
      timeout: 30000,
    },
  );
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(await readFile(join(project, "dictpen-lib.json"), "utf8")), {
    features: ["helloworld"],
  });
});

test("configure and generate replace only generated libraries, including for empty selection", async (t) => {
  const { project, run } = await fixture(t);
  const libs = join(project, "libs");
  await mkdir(libs);
  await writeFile(join(libs, "libjsapi_dictpenlib_old.so"), "old");
  await writeFile(join(libs, "keep.so"), "keep");
  assert.equal(run("configure", "--features", "helloworld").status, 0);
  assert.deepEqual(JSON.parse(await readFile(join(project, "dictpen-lib.json"), "utf8")), {
    features: ["helloworld"],
  });
  assert.equal(run("generate", "--target", "cvi").status, 0);
  assert.equal(await readFile(join(libs, "libjsapi_dictpenlib_helloworld.so"), "utf8"), "native");
  await assert.rejects(readFile(join(libs, "libjsapi_dictpenlib_old.so")), { code: "ENOENT" });
  assert.equal(await readFile(join(libs, "keep.so"), "utf8"), "keep");
  assert.equal(run("configure", "--features", "").status, 0);
  assert.equal(run("generate", "--target", "cvi").status, 0);
  await assert.rejects(readFile(join(libs, "libjsapi_dictpenlib_helloworld.so")), {
    code: "ENOENT",
  });
});

test("invalid features, target and missing builds fail without removing existing libraries", async (t) => {
  const { project, pkg, run } = await fixture(t);
  assert.notEqual(run("configure", "--features", "../invalid").status, 0);
  await assert.rejects(readFile(join(project, "dictpen-lib.json")), { code: "ENOENT" });
  assert.equal(run("configure", "--features", "helloworld").status, 0);
  const libs = join(project, "libs");
  await mkdir(libs);
  const old = join(libs, "libjsapi_dictpenlib_old.so");
  await writeFile(old, "old");
  assert.notEqual(run("generate", "--target", "../invalid").status, 0);
  await rm(join(pkg, "dist", "native", "cvi", "libjsapi_dictpenlib_helloworld.so"));
  assert.match(run("generate", "--target", "cvi").stderr, /Missing native library/);
  assert.equal(await readFile(old, "utf8"), "old");
});

test("generate rejects missing or invalid configuration", async (t) => {
  const { project, run } = await fixture(t);
  assert.match(run("generate", "--target", "cvi").stderr, /run configure first/);
  await writeFile(join(project, "dictpen-lib.json"), '{"features":["../escape"]}');
  assert.match(run("generate", "--target", "cvi").stderr, /Invalid configuration/);
});

test("configure refuses modules without valid published feature metadata", async (t) => {
  const { pkg, run } = await fixture(t);
  await mkdir(join(pkg, "dist/features/unregistered"));
  const result = run("configure", "--features", "unregistered");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /metadata/);
});

test("host-only features cannot be configured, generated or built for device targets", async (t) => {
  const { project, pkg, run } = await fixture(t);
  await mkdir(join(pkg, "dist/features/hostTest"));
  await mkdir(join(pkg, "features/hostTest"));
  await writeFile(join(pkg, "features/hostTest/feature.json"), '{"native":false,"hostOnly":true}');
  assert.match(run("configure", "--features", "hostTest").stderr, /host-only/i);
  await writeFile(join(project, "dictpen-lib.json"), '{"features":["hostTest"]}');
  await writeFile(join(project, "package.json"), "{}");
  assert.match(run("generate").stderr, /host-only/i);
  assert.match(run("build", ".", "--all").stderr, /host-only/i);
});

test("JavaScript-only generation needs no native build and configure preserves build settings", async (t) => {
  const { project, pkg, run } = await fixture(t);
  await mkdir(join(pkg, "dist/features/pm"));
  await mkdir(join(pkg, "features/pm"), { recursive: true });
  await writeFile(join(pkg, "features/pm/feature.json"), '{"native":false}');
  for (const feature of ["buffer", "querystring", "openfalcon"]) {
    await mkdir(join(pkg, "dist/features", feature), { recursive: true });
    await mkdir(join(pkg, "features", feature), { recursive: true });
    await writeFile(join(pkg, "features", feature, "feature.json"), '{"native":false}');
  }
  await rm(join(pkg, "dist/native"), { recursive: true });
  const build = { targets: { arm: { arch: "arm", quickjs: "20200705", bigNum: false } } };
  await writeFile(
    join(project, "dictpen-lib.json"),
    JSON.stringify({ features: ["pm", "buffer", "querystring", "openfalcon"], build }),
  );
  assert.equal(run("generate").status, 0);
  assert.equal(run("configure", "--features", "pm,openfalcon").status, 0);
  assert.deepEqual(
    JSON.parse(await readFile(join(project, "dictpen-lib.json"), "utf8")).build,
    build,
  );
});
