import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";

/** Build metadata belongs to each feature, not to duplicated CLI allowlists. */
export async function readFeature(
  root: string,
  name: string,
): Promise<{ native: boolean; hostOnly?: boolean }> {
  if (!/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(name)) throw new Error(`Unavailable feature: ${name}`);
  try {
    if (!(await stat(join(root, "dist/features", name))).isDirectory())
      throw new Error("missing entry");
    const value = JSON.parse(await readFile(join(root, "features", name, "feature.json"), "utf8"));
    if (
      !value ||
      typeof value !== "object" ||
      Array.isArray(value) ||
      typeof value.native !== "boolean" ||
      (value.hostOnly !== undefined && typeof value.hostOnly !== "boolean") ||
      (value.hostOnly && value.native) ||
      Object.keys(value).some((key) => key !== "native" && key !== "hostOnly")
    )
      throw new Error("invalid schema");
    return value;
  } catch {
    throw new Error(`Unavailable feature: ${name} (missing or invalid metadata)`);
  }
}

export async function deviceFeature(root: string, name: string) {
  const feature = await readFeature(root, name);
  if (feature.hostOnly) throw new Error(`Host-only feature unavailable on devices: ${name}`);
  return feature;
}
