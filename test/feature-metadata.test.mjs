import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const entry = await import("../dist/cli/features.js").catch(() => ({}));
const inspect = async (root, name) => {
  assert.equal(typeof entry.readFeature, "function", "CLI feature metadata reader exists");
  return entry.readFeature(root, name);
};

test("upstream and PM features declare native requirements beside their modules", async () => {
  for (const name of ["core", "pm", "buffer", "querystring", "storage"]) {
    assert.equal((await inspect(resolve("."), name)).native, false);
  }
  for (const name of ["helloworld", "os", "network"])
    assert.equal((await inspect(resolve("."), name)).native, true);
});

test("feature metadata is required and cannot silently invent native capability", async () => {
  const root = await mkdtemp(join(tmpdir(), "pensdk-metadata-"));
  await mkdir(join(root, "dist/features/custom"), { recursive: true });
  await mkdir(join(root, "features/custom"), { recursive: true });
  await assert.rejects(inspect(root, "custom"), /metadata|Unavailable feature/);
  await writeFile(join(root, "features/custom/feature.json"), '{"native":"false"}');
  await assert.rejects(inspect(root, "custom"), /metadata/);
  await writeFile(join(root, "features/custom/feature.json"), '{"native":false}');
  assert.deepEqual(await inspect(root, "custom"), { native: false });
  await assert.rejects(inspect(root, "../custom"), /feature/);
});
