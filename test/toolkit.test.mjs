import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
const api = await import("../dist/cli/platform.js").catch(() => ({}));
const fn = (name) => {
  assert.equal(typeof api[name], "function", name + " exists");
  return api[name];
};

test("native remains off unless opted in with explicit ABI", () => {
  assert.throws(() => fn("checkNativePolicy")({}, { arch: "arm" }, ["os"]), /nativeMode/);
  assert.throws(
    () => fn("checkNativePolicy")({ nativeMode: "package" }, { nativeTarget: "cvi" }, ["os"]),
    /nativeAbi/,
  );
  assert.doesNotThrow(() => fn("checkNativePolicy")({}, {}, []));
  assert.doesNotThrow(() =>
    fn("checkNativePolicy")(
      { nativeMode: "package" },
      { nativeTarget: "cvi", nativeAbi: "armhf-glibc-device" },
      ["os"],
    ),
  );
});

test("target resolution prioritizes explicit override then universal then root", async () => {
  const root = await mkdtemp(join(tmpdir(), "sdk-platform-"));
  const paths = ["core/x7p", "core/universal", "buffer"];
  for (const p of paths) {
    await mkdir(join(root, "dist/features", p), { recursive: true });
    await writeFile(join(root, "dist/features", p, "index.js"), "export {}");
  }
  assert.match(await fn("featureEntry")(root, "core", "x7p"), /x7p[\\/]index.js$/);
  assert.match(await fn("featureEntry")(root, "core", "other"), /universal[\\/]index.js$/);
  assert.match(await fn("featureEntry")(root, "buffer", "other"), /buffer[\\/]index.js$/);
  await assert.rejects(fn("featureEntry")(root, "core", "../x7p"), /target/);
});

test("only staging aliases change and explicit application aliases win", async () => {
  const root = await mkdtemp(join(tmpdir(), "sdk-alias-")),
    staging = join(root, "staging");
  await mkdir(join(root, "dist/features/core/x7p"), { recursive: true });
  await writeFile(join(root, "dist/features/core/x7p/index.js"), "export {}");
  await mkdir(join(staging, "src"), { recursive: true });
  const config = {
    pages: { index: "index.js" },
    options: { alias: { "dictpen-lib/custom": "./custom.js" } },
  };
  await writeFile(join(staging, "src/app.json"), JSON.stringify(config));
  await fn("bindFeatureEntries")(root, staging, ["core"], "x7p");
  const actual = JSON.parse(await readFile(join(staging, "src/app.json"), "utf8"));
  assert.match(actual.options.alias["dictpen-lib/core"], /x7p[\\/]index.js$/);
  assert.equal(actual.options.alias["dictpen-lib/custom"], "./custom.js");
});

test("native receipts bind ABI, bytecode config and actual library bytes", async () => {
  const root = await mkdtemp(join(tmpdir(), "sdk-native-")),
    library = join(root, "lib.so");
  await writeFile(library, "binary");
  const profile = {
    arch: "arm",
    nativeAbi: "armhf-glibc-device",
    quickjs: "20200705",
    bigNum: false,
  };
  const receipt = { ...profile, sha256: createHash("sha256").update("binary").digest("hex") };
  await writeFile(library + ".json", JSON.stringify(receipt));
  await fn("verifyNativeReceipt")(library, profile);
  await assert.rejects(
    fn("verifyNativeReceipt")(library, { ...profile, nativeAbi: "arm-uclibc" }),
    /ABI|receipt/,
  );
  await writeFile(library, "stale");
  await assert.rejects(fn("verifyNativeReceipt")(library, profile), /receipt|hash/);
});
