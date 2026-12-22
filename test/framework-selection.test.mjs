import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, readdir } from "node:fs/promises";
import { resolve, join } from "node:path";
import { buildProject } from "../dist/cli/build.js";

async function project(t, profile) {
  await mkdir(resolve("build/tests"), { recursive: true });
  const root = await mkdtemp(resolve("build/tests/framework-selection-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(
    join(root, "package.json"),
    JSON.stringify({ appid: "8000000000000994", version: "1.0.0" }),
  );
  await writeFile(
    join(root, "dictpen-lib.json"),
    JSON.stringify({
      features: [],
      build: {
        inputs: [],
        targets: { sample: profile },
      },
    }),
  );
  return root;
}

test("unknown framework is rejected explicitly before Falcon toolchain discovery", async (t) => {
  const root = await project(t, {
    framework: "unverified-framework",
    arch: "arm",
    quickjs: "20200705",
    bigNum: false,
  });
  await assert.rejects(buildProject(root, { all: true }), /Unknown framework/);
  assert.equal((await readdir(root)).includes("build"), false);
});

test("OpenFalcon profiles validate their own contract without requesting Node 18", async (t) => {
  const root = await project(t, { framework: "openfalcon", arch: "aarch64" });
  await assert.rejects(buildProject(root, { all: true }), /OpenFalcon.*profile/);
  assert.equal((await readdir(root)).includes("build"), false);
});
