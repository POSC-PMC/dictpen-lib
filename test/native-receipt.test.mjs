import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";

test("explicit native build receipt records ELF architecture, ABI, bytecode configuration and hash", async () => {
  const root = await mkdtemp(join(tmpdir(), "sdk-receipt-")),
    lib = join(root, "module.so");
  const bytes = Buffer.alloc(64);
  bytes.writeUInt32LE(0x464c457f);
  bytes[4] = 2;
  bytes[5] = 1;
  bytes.writeUInt16LE(183, 18);
  await writeFile(lib, bytes);
  const script = resolve("scripts/native-receipt.mjs");
  const bad = spawnSync(process.execPath, [script, lib], { encoding: "utf8" });
  assert.notEqual(bad.status, 0);
  const result = spawnSync(
    process.execPath,
    [script, lib, "aarch64-glibc-device", "20200705", "false"],
    { encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(await readFile(lib + ".json", "utf8")), {
    arch: "aarch64",
    nativeAbi: "aarch64-glibc-device",
    quickjs: "20200705",
    bigNum: false,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  });
});
