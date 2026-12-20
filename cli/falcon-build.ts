import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { packageApp } from "./package.js";
import type { BuildContext } from "./build.js";

async function run(): Promise<void> {
  const context = JSON.parse(await readFile(process.argv[2]!, "utf8")) as BuildContext & {
    adapter?: string;
  };
  const { root, falcon, profile } = context;
  const adapter = context.adapter
    ? createRequire(join(context.project, "package.json"))(context.adapter)
    : {};
  if (adapter.prepare !== undefined && typeof adapter.prepare !== "function")
    throw new Error("Invalid build adapter.prepare.");
  if (adapter.validate !== undefined && typeof adapter.validate !== "function")
    throw new Error("Invalid build adapter.validate.");
  if (adapter.prepare) await adapter.prepare(context);
  const fromFalcon = createRequire(join(falcon, "package.json"));
  const info = fromFalcon(join(falcon, "src/libs/appinfo.js"));
  await mkdir(join(root, ".falcon_"), { recursive: true });
  await mkdir(join(root, ".falcon_tmp"), { recursive: true });
  if (!(await info.init(root))) throw new Error("Invalid Falcon project.");
  // Use the build steps directly: the public CLI and build action send telemetry.
  // Legacy CLI plugins can resolve packages before its own alias plugin.
  // Pin selected feature entries at the front, scoped to this build worker only.
  let aliases: Record<string, string> = {};
  try {
    const app = JSON.parse(await readFile(join(root, "src/app.json"), "utf8"));
    aliases = Object.fromEntries(
      Object.entries(app.options?.alias ?? {})
        .filter(([key, value]) => key.startsWith("dictpen-lib/") && typeof value === "string")
        .map(([key, value]) => [key, resolve(root, value as string).replaceAll("\\", "/")]),
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const restore: Array<() => void> = [];
  try {
    if (Object.keys(aliases).length)
      for (const name of ["rollup.config.js", "rollup.config.service.js"]) {
        const path = fromFalcon.resolve(join(falcon, "src/libs", name));
        const original = fromFalcon(path);
        const cached = fromFalcon.cache[path]!;
        cached.exports = async (...args: unknown[]) => {
          const config = await original(...args);
          if (!Array.isArray(config?.input?.plugins))
            throw new Error("Unsupported Falcon Rollup config");
          config.input.plugins.unshift({
            name: "dictpen-platform",
            resolveId(source: string) {
              return Object.hasOwn(aliases, source) ? aliases[source] : null;
            },
          });
          return config;
        };
        restore.push(() => {
          cached.exports = original;
        });
      }
    const build = fromFalcon(join(falcon, "src/steps/build.js"));
    await build({ minify: false, mock: false, env: [] });
  } finally {
    for (const reset of restore.reverse()) reset();
  }
  const qjsc = fromFalcon(join(falcon, "src/steps/qjsc.js"));
  const manifest = fromFalcon(join(falcon, "src/steps/manifest.js"));
  const share = fromFalcon(join(falcon, "src/libs/share.js"));
  await qjsc(share.internalModules);
  await manifest.generate();
  if (adapter.validate) await adapter.validate(context);
  await packageApp(root, join(root, "package.amr"), profile.arch);
  const pkg = fromFalcon(join(falcon, "package.json"));
  await writeFile(
    join(root, "build-tools.json"),
    JSON.stringify({ node: process.version, falcon: pkg.version }),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch((error) => {
    console.error(error instanceof Error ? error.stack : error);
    process.exitCode = 1;
  });
}
