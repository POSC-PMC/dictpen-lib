import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { packageApp } from "./package.js";
import type { BuildContext } from "./build.js";
import { verifyFalconCheckout } from "./falcon-toolchain.js";

const sdkImport = (id: unknown) =>
  typeof id === "string" && (id === "dictpen-lib" || id.startsWith("dictpen-lib/"));

async function run(): Promise<void> {
  const context = JSON.parse(await readFile(process.argv[2]!, "utf8")) as BuildContext & {
    adapter?: string;
  };
  const { root, falcon, profile } = context;
  const expected = profile.toolchainRevision;
  const typescript = profile.typescript ?? false;
  const required = [...(profile.requiredJsOverrides ?? [])];
  const sdkAliases = Object.fromEntries(
    Object.entries(context.jsEntries).map(([name, entry]) => [
      `dictpen-lib/${name}`,
      `node_modules/dictpen-lib/features/${entry}`,
    ]),
  );
  const adapter = context.adapter
    ? createRequire(join(context.project, "package.json"))(context.adapter)
    : {};
  if (adapter.prepare !== undefined && typeof adapter.prepare !== "function")
    throw new Error("Invalid build adapter.prepare.");
  if (adapter.validate !== undefined && typeof adapter.validate !== "function")
    throw new Error("Invalid build adapter.validate.");
  if (adapter.prepare) await adapter.prepare(context);
  const revision = expected && verifyFalconCheckout(falcon, expected);
  const fromFalcon = createRequire(join(falcon, "package.json"));
  const info = fromFalcon(join(falcon, "src/libs/appinfo.js"));
  await mkdir(join(root, ".falcon_"), { recursive: true });
  await mkdir(join(root, ".falcon_tmp"), { recursive: true });
  if (!(await info.init(root))) throw new Error("Invalid Falcon project.");
  // Use the build steps directly: the public CLI and build action send telemetry.
  // Legacy CLI plugins can resolve packages before its own alias plugin.
  // Pin selected feature entries at the front, scoped to this build worker only.
  let aliases: Record<string, string> = {};
  if (!revision)
    try {
      const app = JSON.parse(await readFile(join(root, "src/app.json"), "utf8"));
      if (Array.isArray(app.options?.external) && app.options.external.some(sdkImport))
        throw new Error("Conflicting Falcon external for dictpen-lib.");
      aliases = Object.fromEntries(
        Object.entries(app.options?.alias ?? {})
          .filter(([key, value]) => key.startsWith("dictpen-lib/") && typeof value === "string")
          .map(([key, value]) => [key, resolve(root, value as string).replaceAll("\\", "/")]),
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  if (!revision) {
    for (const feature of required) {
      const key = `dictpen-lib/${feature}`;
      if (aliases[key] !== resolve(root, sdkAliases[key]!).replaceAll("\\", "/"))
        throw new Error(`Required SDK alias mismatch: ${key}`);
    }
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
    // The pinned compiler exposes an in-memory resolver; app metadata is serialized
    // during build, so omit the transient paths from JSON and restore it afterwards.
    if (!revision) {
      // Keep aliases for Rollup, but don't ship the build machine's absolute
      // paths in App.meta. Preserve aliases supplied by the application.
      const meta = info.getAppMeta?.();
      const options = meta?.options;
      if (options?.alias && Object.keys(sdkAliases).length) {
        const serialized = { ...options, alias: { ...options.alias } };
        for (const [key, entry] of Object.entries(sdkAliases)) {
          const generated = resolve(root, entry).replaceAll("\\", "/");
          if (serialized.alias[key] === generated) delete serialized.alias[key];
        }
        meta.options = { ...options, toJSON: () => serialized };
        restore.push(() => { meta.options = options; });
      }
    } else {
      const meta = info.getAppMeta?.();
      if (!meta && Object.keys(sdkAliases).length)
        throw new Error("Falcon SDK aliases require getAppMeta().");
      if (meta) {
        const options = meta.options;
        if (
          Object.keys(options?.alias ?? {}).some(sdkImport) ||
          (Array.isArray(options?.external) && options.external.some(sdkImport))
        )
          throw new Error("Conflicting Falcon alias or external for dictpen-lib.");
        meta.options = {
          ...options,
          alias: { ...options?.alias, ...sdkAliases },
          toJSON: () => options,
        };
        restore.push(() => {
          meta.options = options;
        });
      }
    }
    await build({ minify: false, mock: false, env: [], ...(revision ? { ts: typescript } : {}) });
  } finally {
    for (const reset of restore.reverse()) reset();
  }
  const qjsc = fromFalcon(join(falcon, "src/steps/qjsc.js"));
  const manifest = fromFalcon(join(falcon, "src/steps/manifest.js"));
  const share = fromFalcon(join(falcon, "src/libs/share.js"));
  const unresolved = share.internalModules?.find(sdkImport);
  if (unresolved) throw new Error(`Unresolved SDK import: ${unresolved}`);
  await qjsc(share.internalModules);
  await manifest.generate();
  if (adapter.validate) await adapter.validate(context);
  await packageApp(root, join(root, "package.amr"), profile.arch);
  const pkg = fromFalcon(join(falcon, "package.json"));
  await writeFile(
    join(root, "build-tools.json"),
    JSON.stringify({
      node: process.version,
      falcon: pkg.version,
      ...(revision ? { revision, typescript } : {}),
    }),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch((error) => {
    console.error(error instanceof Error ? error.stack : error);
    process.exitCode = 1;
  });
}
