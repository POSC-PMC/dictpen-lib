#!/usr/bin/env node
import { checkbox, select } from "@inquirer/prompts";
import { Command } from "commander";
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const configPath = resolve("dictpen-lib.json");
const nativeRoot = join(packageRoot, "dist", "native");
const libraryName = (feature: string) => `libjsapi_dictpenlib_${feature}.so`;
const jsOnlyFeatures = new Set([
  "core",
  "storage",
  "http",
  "camera",
  "media",
  "power",
  "benchmark",
]);

async function directories(path: string): Promise<string[]> {
  try {
    return (await readdir(path, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
  } catch (error) {
    if (isNotFound(error)) return [];
    throw error;
  }
}

function isNotFound(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

async function readConfig(): Promise<{ features: string[] }> {
  let contents;
  try {
    contents = await readFile(configPath, "utf8");
  } catch (error) {
    if (isNotFound(error)) throw new Error("Configuration not found; run configure first.");
    throw error;
  }
  let config: unknown;
  try {
    config = JSON.parse(contents);
  } catch (error) {
    throw new Error(
      `Invalid configuration: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (
    !config ||
    typeof config !== "object" ||
    !("features" in config) ||
    !Array.isArray(config.features) ||
    config.features.some(
      (feature) => typeof feature !== "string" || !/^[a-zA-Z0-9_-]+$/.test(feature),
    ) ||
    new Set(config.features).size !== config.features.length
  ) {
    throw new Error("Invalid configuration: features must be an array of unique feature names.");
  }
  return { features: config.features };
}

const program = new Command();
program
  .name("dictpen-lib")
  .description("Configure and generate native libraries for dictpen applications.");

program
  .command("configure")
  .description("Select features and save them to dictpen-lib.json")
  .option("--features <features>", "comma-separated feature names; empty to clear")
  .action(async (options: { features?: string }) => {
    const available = await directories(join(packageRoot, "dist", "features"));
    let features;
    if (options.features !== undefined) {
      features =
        options.features === "" ? [] : options.features.split(",").map((name) => name.trim());
    } else {
      let selected: string[] = [];
      try {
        selected = (await readConfig()).features;
      } catch (error) {
        if (!(error instanceof Error) || !error.message.startsWith("Configuration not found;"))
          throw error;
      }
      features = await checkbox({
        message: "Select features",
        choices: available.map((name) => ({ name, value: name, checked: selected.includes(name) })),
      });
    }
    const invalid = features.find((name) => !available.includes(name));
    if (invalid !== undefined) throw new Error(`Unavailable feature: ${invalid}`);
    if (new Set(features).size !== features.length) throw new Error("Duplicate feature selection.");
    await writeFile(configPath, `${JSON.stringify({ features }, null, 2)}\n`);
    console.log("Configuration saved to dictpen-lib.json.");
  });

program
  .command("generate")
  .description("Copy the selected native libraries to ./libs")
  .option("--target <target>", "target platform")
  .action(async (options: { target?: string }) => {
    const { features } = await readConfig();
    const available = await directories(join(packageRoot, "dist", "features"));
    const invalid = features.find((name) => !available.includes(name));
    if (invalid !== undefined) throw new Error(`Unavailable feature: ${invalid}`);
    const targets = await directories(nativeRoot);
    if (!targets.length)
      throw new Error("No native targets found; build the native libraries first.");
    const target =
      options.target ??
      (await select({
        message: "Select target platform",
        choices: targets.map((name) => ({ name, value: name })),
      }));
    if (!targets.includes(target)) throw new Error(`Unavailable target: ${target}`);
    const source = join(nativeRoot, target);
    const entries = await readdir(source, { withFileTypes: true });
    for (const feature of features) {
      if (jsOnlyFeatures.has(feature)) continue;
      if (!entries.some((entry) => entry.name === libraryName(feature) && entry.isFile())) {
        throw new Error(`Missing native library for feature ${feature} on target ${target}.`);
      }
    }
    const destination = resolve("libs");
    await mkdir(destination, { recursive: true });
    for (const entry of await readdir(destination, { withFileTypes: true })) {
      if (
        (entry.isFile() || entry.isSymbolicLink()) &&
        /^libjsapi_dictpenlib_.*\.so$/.test(entry.name)
      ) {
        await rm(join(destination, entry.name));
      }
    }
    let copied = 0;
    for (const feature of features) {
      if (jsOnlyFeatures.has(feature)) continue;
      await copyFile(join(source, libraryName(feature)), join(destination, libraryName(feature)));
      copied++;
    }
    console.log(`Generated ${copied} native libraries for ${target} in ./libs.`);
  });

try {
  await program.parseAsync();
} catch (error) {
  console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
