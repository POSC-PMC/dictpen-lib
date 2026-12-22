#!/usr/bin/env node
import { checkbox, select } from "@inquirer/prompts";
import { Command } from "commander";
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildProject } from "./build.js";
import { deviceFeature, readFeature } from "./features.js";

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const configPath = resolve("dictpen-lib.json");
const nativeRoot = join(packageRoot, "dist", "native");
const libraryName = (feature: string) => `libjsapi_dictpenlib_${feature}.so`;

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

async function readConfig(): Promise<{ features: string[]; [key: string]: unknown }> {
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
  return config as { features: string[]; [key: string]: unknown };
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
    let existing: { features: string[]; [key: string]: unknown } = { features: [] };
    try {
      existing = await readConfig();
    } catch (error) {
      if (!(error instanceof Error) || !error.message.startsWith("Configuration not found;"))
        throw error;
    }
    let features;
    if (options.features !== undefined) {
      features =
        options.features === "" ? [] : options.features.split(",").map((name) => name.trim());
    } else {
      const selected = existing.features;
      const choices = [];
      for (const name of available) {
        if (!(await readFeature(packageRoot, name)).hostOnly)
          choices.push({ name, value: name, checked: selected.includes(name) });
      }
      features = await checkbox({
        message: "Select features",
        choices,
      });
    }
    const invalid = features.find((name) => !available.includes(name));
    if (invalid !== undefined) throw new Error(`Unavailable feature: ${invalid}`);
    if (new Set(features).size !== features.length) throw new Error("Duplicate feature selection.");
    for (const feature of features) await deviceFeature(packageRoot, feature);
    await writeFile(configPath, `${JSON.stringify({ ...existing, features }, null, 2)}\n`);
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
    const nativeFeatures: string[] = [];
    for (const feature of features)
      if ((await deviceFeature(packageRoot, feature)).native) nativeFeatures.push(feature);
    const targets = nativeFeatures.length ? await directories(nativeRoot) : [];
    if (nativeFeatures.length && !targets.length)
      throw new Error("No native targets found; build the native libraries first.");
    const target =
      options.target ??
      (nativeFeatures.length
        ? await select({
            message: "Select target platform",
            choices: targets.map((name) => ({ name, value: name })),
          })
        : "JavaScript-only");
    if (nativeFeatures.length && !targets.includes(target))
      throw new Error(`Unavailable target: ${target}`);
    const source = join(nativeRoot, target);
    const entries = nativeFeatures.length ? await readdir(source, { withFileTypes: true }) : [];
    for (const feature of features) {
      if (!nativeFeatures.includes(feature)) continue;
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
      if (!nativeFeatures.includes(feature)) continue;
      await copyFile(join(source, libraryName(feature)), join(destination, libraryName(feature)));
      copied++;
    }
    console.log(`Generated ${copied} native libraries for ${target} in ./libs.`);
  });

program
  .command("build [project]")
  .description("Compile and package a Falcon or OpenFalcon application per configured target")
  .option("--target <target>", "build one configured target")
  .option("--all", "build all configured targets")
  .option("--appid <appid>", "override only the staged application identity")
  .option("--node <path>", "local Node 18 executable for Falcon (PENSDK_NODE18)")
  .option("--falcon-cli <path>", "local aiot-vue-cli entry (PENSDK_AIOT_CLI)")
  .action(
    async (
      project: string = ".",
      options: {
        target?: string;
        all?: boolean;
        node?: string;
        falconCli?: string;
        appid?: string;
      },
    ) => {
      await buildProject(project, options);
    },
  );

try {
  await program.parseAsync();
} catch (error) {
  console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
