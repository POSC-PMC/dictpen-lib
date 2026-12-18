import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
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
  const build = fromFalcon(join(falcon, "src/steps/build.js"));
  const qjsc = fromFalcon(join(falcon, "src/steps/qjsc.js"));
  const manifest = fromFalcon(join(falcon, "src/steps/manifest.js"));
  const share = fromFalcon(join(falcon, "src/libs/share.js"));
  await build({ minify: false, mock: false, env: [] });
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
