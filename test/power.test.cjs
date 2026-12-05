"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const root = path.resolve(__dirname, "../features/power/x7p");
const api = () => import("../dist/features/power/universal/power.js");
const hasCode = (expected) => (error) => error.code === expected && error.name === "SDKError";

test("percent-only binding is explicit, lazy and reads once per call", async () => {
  const { createPower } = await api();
  let count = 0;
  const power = createPower({
    readPercent() {
      return [0, 58, 100][count++];
    },
  });
  assert.deepEqual(Object.keys(power), ["readPercent"]);
  assert.equal(count, 0);
  assert.throws(() => power.readPercent("/sys/other"), hasCode("EINVAL"));
  assert.equal(count, 0);
  assert.deepEqual([power.readPercent(), power.readPercent(), power.readPercent()], [0, 58, 100]);
  assert.equal(count, 3);
});

test("no port, missing data or denied read never yield a fallback battery level", async () => {
  const { createPower } = await api();
  for (const native of [
    undefined,
    {},
    {
      getInfo() {
        return { batteryPercent: 66 };
      },
    },
    {
      readPercent() {
        throw Error("private path");
      },
    },
    {
      readPercent() {
        throw { code: "ENOTSUP" };
      },
    },
  ]) {
    assert.throws(
      () => createPower(native).readPercent(),
      (e) => hasCode("ENOTSUP")(e) && !e.message.includes("private"),
    );
  }
  assert.throws(
    () =>
      createPower({
        readPercent() {
          throw { code: "EINTEGRITY" };
        },
      }).readPercent(),
    hasCode("EINTEGRITY"),
  );
});

test("JS boundary accepts integers only, does not coerce, clamp or infer charging", async () => {
  const { createPower } = await api();
  for (const value of [
    -1,
    101,
    0.1,
    NaN,
    Infinity,
    "42",
    null,
    true,
    { percent: 1 },
    Promise.resolve(1),
  ]) {
    assert.throws(
      () => createPower({ readPercent: () => value }).readPercent(),
      hasCode("EINTEGRITY"),
    );
  }
});

test("native reader checks the fixed path, bounded complete tokens, cleanup and failures", (t) => {
  const cc =
    process.env.CC || ["clang", "gcc", "cc"].find((c) => spawnSync(c, ["--version"]).status === 0);
  if (!cc) return t.skip("host C compiler unavailable; set CC to run reader fixtures");
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "pensdk-power-test-"));
  try {
    const binary = path.join(work, process.platform === "win32" ? "test.exe" : "test");
    const build = spawnSync(
      cc,
      [
        "-std=c11",
        "-Wall",
        "-Wextra",
        "-Werror",
        path.join(root, "native/power/test_reader.c"),
        "-o",
        binary,
      ],
      { cwd: work, encoding: "utf8" },
    );
    assert.equal(build.status, 0, String(build.error || build.stderr));
    const run = spawnSync(binary, [], { cwd: work, encoding: "utf8" });
    assert.equal(run.status, 0, String(run.error || run.stderr));
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
});
