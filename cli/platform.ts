import { readFile, writeFile, stat } from "node:fs/promises";
import { join, isAbsolute } from "node:path";
import { createHash } from "node:crypto";
import type { BuildProfile } from "./build.js";

const token = (value: unknown): value is string =>
  typeof value === "string" && /^[a-zA-Z0-9_-]+$/.test(value);
export function checkNativePolicy(
  build: { nativeMode?: unknown },
  profile: Partial<BuildProfile>,
  features: string[],
) {
  if (build.nativeMode !== undefined && !["off", "package"].includes(String(build.nativeMode)))
    throw new Error("Invalid nativeMode.");
  if (!features.length) return;
  if (build.nativeMode !== "package")
    throw new Error(
      "Native features require explicit build.nativeMode=package; prefer firmware JSAPI when available.",
    );
  if (
    !token(profile.nativeTarget) ||
    typeof profile.nativeAbi !== "string" ||
    !/^[A-Za-z0-9_.+-]{1,128}$/.test(profile.nativeAbi)
  )
    throw new Error("Native features require explicit nativeTarget and nativeAbi.");
}

export async function verifyNativeReceipt(library: string, profile: BuildProfile) {
  const receipt = JSON.parse(await readFile(library + ".json", "utf8"));
  const bytes = await readFile(library);
  if (
    receipt.arch !== profile.arch ||
    receipt.nativeAbi !== profile.nativeAbi ||
    receipt.quickjs !== profile.quickjs ||
    receipt.bigNum !== profile.bigNum ||
    receipt.sha256 !== createHash("sha256").update(bytes).digest("hex")
  )
    throw new Error("Native ABI/config/hash receipt mismatch: " + library);
  return bytes;
}

export async function featureEntry(sdk: string, feature: string, target: string) {
  if (!token(feature) || !token(target)) throw new Error("Invalid feature or JS target.");
  for (const entry of [
    join(sdk, "dist/features", feature, target, "index.js"),
    join(sdk, "dist/features", feature, "universal/index.js"),
    join(sdk, "dist/features", feature, "index.js"),
  ]) {
    try {
      if ((await stat(entry)).isFile()) return entry;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  throw new Error("Feature entry unavailable: " + feature);
}

/** Rewrite staging only. The consumer selects the JS API adapter separately from ELF ABI. */
export async function bindFeatureEntries(
  sdk: string,
  staging: string,
  features: string[],
  target: string,
  stagedEntries?: Record<string, string>,
) {
  const path = join(staging, "src/app.json");
  let app;
  try {
    app = JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
  const record = (v: unknown): v is Record<string, any> =>
    v !== null && typeof v === "object" && !Array.isArray(v);
  if (!record(app) || (app.options !== undefined && !record(app.options)))
    throw new Error("Invalid app options.");
  app.options ??= {};
  if (app.options.alias !== undefined && !record(app.options.alias))
    throw new Error("Invalid app aliases.");
  app.options.alias ??= {};
  for (const feature of features) {
    const key = "dictpen-lib/" + feature;
    if (Object.hasOwn(app.options.alias, key)) continue;
    const entry = stagedEntries
      ? join(staging, "node_modules/dictpen-lib/features", stagedEntries[feature]!)
      : await featureEntry(sdk, feature, target);
    if (!isAbsolute(entry)) throw new Error("Feature entry must be absolute.");
    app.options.alias[key] = entry.replaceAll("\\", "/");
  }
  await writeFile(path, JSON.stringify(app, null, 2) + "\n");
}
