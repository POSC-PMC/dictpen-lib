import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const source = await readFile(
  new URL("../examples/device-test/src/test-framework/runner.js", import.meta.url),
  "utf8",
);
const { createRunner } = await import(
  `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`
);
const registrySource = await readFile(new URL("../examples/device-test/src/test-framework/registry.js", import.meta.url), "utf8");
const { createRegistry } = await import(`data:text/javascript;base64,${Buffer.from(registrySource).toString("base64")}`);

test("device assertion smoke test uses uvu throws correctly", async () => {
  const require = createRequire(new URL("../examples/device-test/package.json", import.meta.url));
  const uvu = require("uvu/assert");
  const deviceSource = await readFile(
    new URL("../examples/device-test/src/tests/framework.js", import.meta.url),
    "utf8",
  );
  const registryUrl = `data:text/javascript;base64,${Buffer.from(registrySource).toString("base64")}`;
  const moduleSource = deviceSource.replace('import * as assert from "uvu/assert";', "const assert = globalThis.__deviceTestAssert;").replace('"../test-framework/registry"', JSON.stringify(registryUrl));
  globalThis.__deviceTestAssert = uvu;
  try {
    const url = `data:text/javascript;base64,${Buffer.from(moduleSource).toString("base64")}`;
    await import(url);
    const registry = await import(registryUrl);
    await registry.nodes[0].children[0].run();
    await import(url);
    const first = [];
    const second = [];
    createRunner(registry.nodes, (state) => first.push(state));
    createRunner(registry.nodes, (state) => second.push(state));
    assert.equal(first[0].results.length, 2);
    assert.equal(second[0].results.length, 2);
  } finally {
    delete globalThis.__deviceTestAssert;
  }
});

test("nested suites retain paths and individual tests can be rerun", async () => {
  const states = [];
  const registry = createRegistry();
  registry.suite("file", () => registry.suite("group", () => registry.test("nested", "test", () => {})));
  const runner = createRunner(registry.nodes, (state) => states.push(state));
  assert.deepEqual(states[0].results[0].path, ["file", "group"]);
  await runner.run("nested");
  assert.deepEqual(states.at(-1).results[0].path, ["file", "group"]);
  assert.equal(states.at(-1).results[0].status, "passed");
  assert.throws(
    () =>
      createRunner(
        [
          { id: "x", run() {} },
          { id: "x", run() {} },
        ],
        () => {},
      ),
    /duplicate/,
  );
});

test("runs all cases, records assertion details, and reruns one case", async () => {
  const states = [];
  let fail = true;
  const runner = createRunner(
    [
      {
        id: "a",
        name: "a",
        run() {
          if (fail) throw Object.assign(new Error("wrong"), { expects: 2, actual: 1 });
        },
      },
      { id: "b", name: "b", async run() {} },
    ],
    (state) => states.push(state),
  );
  assert.equal(states[0].results[0].status, "pending");
  await runner.run();
  let state = states.at(-1);
  assert.deepEqual(
    state.results.map((item) => item.status),
    ["failed", "passed"],
  );
  assert.equal(state.results[0].expected, "2");
  assert.equal(state.results[0].actual, "1");
  assert.match(state.results[0].error, /wrong/);
  fail = false;
  await runner.run("a");
  state = states.at(-1);
  assert.deepEqual(
    state.results.map((item) => item.status),
    ["passed", "passed"],
  );
  assert.equal(state.results[0].error, undefined);
  await assert.rejects(runner.run("missing"), /Unknown test/);
});

test("timeout permits rerun and ignores late completion; overlapping starts are rejected", async () => {
  const states = [];
  let finish;
  let first = true;
  const runner = createRunner(
    [
      {
        id: "a",
        name: "a",
        run() {
          if (first) {
            first = false;
            return new Promise((resolve) => {
              finish = resolve;
            });
          }
        },
      },
    ],
    (state) => states.push(state),
    10,
  );
  const pending = runner.run();
  assert.equal(await runner.run(), false);
  await pending;
  assert.equal(states.at(-1).results[0].status, "timeout");
  await runner.run("a");
  finish();
  await Promise.resolve();
  assert.equal(states.at(-1).results[0].status, "passed");
});
