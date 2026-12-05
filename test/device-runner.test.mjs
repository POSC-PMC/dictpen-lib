import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const source = await readFile(
  new URL("../examples/device-test/src/tests/runner.js", import.meta.url),
  "utf8",
);
const { createRunner } = await import(
  `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`
);

test("device assertion smoke test uses uvu throws correctly", async () => {
  const require = createRequire(new URL("../examples/device-test/package.json", import.meta.url));
  const uvu = require("uvu/assert");
  const deviceSource = await readFile(
    new URL("../examples/device-test/src/tests/index.js", import.meta.url),
    "utf8",
  );
  const body = deviceSource.match(/name: "uvu assertions", run\(\) \{([\s\S]*?)\n    \} \}/)[1];
  new Function("assert", body)(uvu);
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
