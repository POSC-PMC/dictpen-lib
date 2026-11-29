// Copy hand-written declaration files next to compiled features.
import { cpSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const from = join(root, "features");
const to = join(root, "dist", "features");
function walk(directory) {
  for (const name of readdirSync(directory)) {
    const file = join(directory, name);
    const stat = statSync(file);
    if (stat.isDirectory()) walk(file);
    else if (name.endsWith(".d.ts")) {
      const target = join(to, relative(from, file));
      mkdirSync(dirname(target), { recursive: true });
      cpSync(file, target);
    }
  }
}
walk(from);
