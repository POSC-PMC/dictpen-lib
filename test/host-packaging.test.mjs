import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import test from "node:test";

const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const require = createRequire(import.meta.url);

test("optional native build tools are explicit Node exports, not device features", () => {
  for (const entry of ["build", "keyboard-build", "verify-libs"]) {
    const key = `./miniapp-native/${entry}`;
    assert.equal(typeof pkg.exports[key], "string", key);
    const path = pkg.exports[key].slice(2);
    assert.ok(pkg.files.includes(path), path);
    assert.ok(require.resolve(`dictpen-lib/miniapp-native/${entry}`).endsWith(".cjs"));
  }
  assert.ok(!pkg.files.includes("features/miniapp-native"));
});
