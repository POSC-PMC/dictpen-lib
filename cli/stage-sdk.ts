import { cp, lstat, mkdir, readdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readFeature } from "./features.js";

const sdkRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const namePattern = /^[a-zA-Z0-9_-]+$/;
interface FeatureExport {
  types: string;
  import: string;
  default: string;
}

/** Build-local package exports select a device entry while keeping relative dependencies intact. */
export async function stageSDK(
  root: string,
  features: string[],
  jsTarget = "universal",
  required: string[] = [],
): Promise<Record<string, string>> {
  if (typeof root !== "string" || !root.trim()) throw new Error("Invalid SDK staging root.");
  if (typeof jsTarget !== "string" || !namePattern.test(jsTarget))
    throw new Error("Invalid SDK JS target.");
  if (
    !Array.isArray(features) ||
    features.some((feature) => typeof feature !== "string" || !namePattern.test(feature))
  ) {
    throw new Error("Invalid SDK feature selection.");
  }
  if (new Set(features).size !== features.length) throw new Error("Duplicate SDK features.");
  if (
    !Array.isArray(required) ||
    new Set(required).size !== required.length ||
    required.some((name) => !features.includes(name) || jsTarget === "universal")
  ) {
    throw new Error(
      "Invalid required JS overrides: select a device target and unique enabled features.",
    );
  }

  const source = join(sdkRoot, "dist/features");
  const entries: Record<string, string> = {};
  const exports: Record<string, FeatureExport> = {};
  const deviceDirectories: string[] = [];
  if (features.length) {
    for (const entry of await readdir(source, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const { hostOnly } = await readFeature(sdkRoot, entry.name);
      if (!hostOnly) deviceDirectories.push(entry.name);
      else if (features.includes(entry.name))
        throw new Error(`Host-only feature unavailable on devices: ${entry.name}`);
    }
    for (const feature of features) {
      if (!deviceDirectories.includes(feature)) throw new Error(`Unknown SDK feature: ${feature}`);
      let selected: string | undefined;
      const device = `${feature}/${jsTarget}/index.js`;
      // lstat alone accepts the wrong spelling on case-insensitive volumes.
      const names = await readdir(join(source, feature));
      const candidates = [`${feature}/index.js`];
      if (names.includes("universal")) candidates.unshift(`${feature}/universal/index.js`);
      if (jsTarget !== "universal" && names.includes(jsTarget)) candidates.unshift(device);
      for (const candidate of candidates) {
        try {
          if ((await lstat(join(source, candidate))).isFile()) {
            selected = candidate;
            break;
          }
        } catch (error) {
          if (!["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? ""))
            throw error;
        }
      }
      if (!selected) throw new Error(`SDK feature has no compiled entry: ${feature}`);
      if (required.includes(feature) && selected !== device) {
        throw new Error(`Missing required JS override: ${device}`);
      }
      entries[feature] = selected;
      const entry = "./features/" + selected;
      exports["./" + feature] = {
        types: entry.slice(0, -3) + ".d.ts",
        import: entry,
        default: entry,
      };
    }
  }

  // All target, feature and entry validation finishes before touching the consumer stage.
  const destination = join(resolve(root), "node_modules/dictpen-lib");
  await mkdir(destination, { recursive: true });
  for (const feature of deviceDirectories)
    await cp(join(source, feature), join(destination, "features", feature), { recursive: true });
  await writeFile(
    join(destination, "package.json"),
    JSON.stringify({ name: "dictpen-lib", type: "module", exports }, null, 2) + "\n",
  );
  return entries;
}
