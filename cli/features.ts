import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";

/** Build metadata belongs to each feature, not to duplicated CLI allowlists. */
export async function readFeature(root: string, name: string): Promise<{ native: boolean }> {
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
      Object.keys(value).some((key) => key !== "native")
    )
      throw new Error("invalid schema");
    return { native: value.native };
  } catch {
    throw new Error(`Unavailable feature: ${name} (missing or invalid metadata)`);
  }
}
