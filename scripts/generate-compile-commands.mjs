#!/usr/bin/env node
import { accessSync, constants, mkdirSync, writeFileSync } from "node:fs";
import { delimiter, dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
if (args.length > 1) {
  console.error("Usage: node scripts/generate-compile-commands.mjs [target]");
  process.exit(1);
}

const target = args[0] ?? "cvi";
const extensions =
  process.platform === "win32" ? (process.env.PATHEXT ?? ".EXE;.CMD;.BAT").split(";") : [""];
const zig = (process.env.PATH ?? "")
  .split(delimiter)
  .flatMap((directory) =>
    extensions.map((extension) => resolve(directory || ".", `zig${extension}`)),
  )
  .find((path) => {
    try {
      accessSync(path, constants.X_OK);
      return true;
    } catch (error) {
      if (error.code === "ENOENT" || error.code === "EACCES" || error.code === "ENOTDIR")
        return false;
      throw error;
    }
  });

if (!zig || !isAbsolute(zig)) {
  console.error("zig not found in PATH");
  process.exit(1);
}

const outputDir = resolve(root, "build", "clice", target);
mkdirSync(outputDir, { recursive: true });
const config = resolve(outputDir, "bear-config.json");
writeFileSync(
  config,
  `${JSON.stringify(
    {
      compilation: { compilers_to_recognize: [{ executable: zig }] },
    },
    null,
    2,
  )}\n`,
);

const result = spawnSync(
  "bear",
  [
    "--config",
    config,
    "--output",
    resolve(outputDir, "compile_commands.json"),
    "--",
    "make",
    "-B",
    `TARGET=${target}`,
  ],
  { cwd: root, stdio: "inherit" },
);
if (result.error) {
  console.error(`Failed to run Bear: ${result.error.message}`);
  process.exit(1);
}
if (result.signal) {
  console.error(`Bear terminated by signal ${result.signal}`);
  process.exit(1);
}
process.exit(result.status ?? 1);
