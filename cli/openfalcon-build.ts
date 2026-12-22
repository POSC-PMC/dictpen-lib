import { access, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { filesIn } from "./package.js";
import type { BuildContext } from "./build.js";

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

// A valid entry module does not guarantee that every lazy chunk survived packing.
async function verifyArchive(amr: string, expected: Map<string, string>) {
  const { zip } = createRequire(import.meta.url)("compressing");
  await new Promise<void>((resolve, reject) => {
    const archive = new zip.UncompressStream({
      source: amr,
      yauzl: { decodeStrings: true, strictFileNames: true },
    });
    archive.on("error", reject);
    archive.on(
      "entry",
      (
        { name, type, yauzl }: { name: string; type: string; yauzl: { fileNameLength: number } },
        stream: NodeJS.ReadableStream,
        next: () => void,
      ) => {
        if (type === "directory") return next();
        const hash = createHash("sha256");
        pipeline(stream, hash).then(() => {
          // compressing normalizes './' and repeated separators in entry names.
          if (
            Buffer.byteLength(name) !== yauzl.fileNameLength ||
            expected.get(name) !== hash.digest("hex")
          ) {
            reject(new Error(`Unexpected or changed OpenFalcon archive entry: ${name}`));
          }
          expected.delete(name);
          next();
        }, reject);
      },
    );
    archive.on("finish", () => {
      if (expected.size)
        reject(new Error(`Missing OpenFalcon archive entry: ${expected.keys().next().value}`));
      else resolve();
    });
  });
}

/** Invoke the audited plugin API, never the interactive CLI or a project Vite config. */
async function run(): Promise<void> {
  const context = JSON.parse(await readFile(process.argv[2]!, "utf8")) as BuildContext & {
    adapter?: string;
  };
  const { root, project, profile } = context;
  if (Number(process.versions.node.split(".")[0]) < 20)
    throw new Error("OpenFalcon requires Node >=20.");
  const toolchain = resolve(project, profile.toolchain!);
  const revision = spawnSync("git", ["rev-parse", "--show-prefix", "HEAD"], {
    cwd: toolchain,
    encoding: "utf8",
  });
  if (
    revision.error ||
    revision.status !== 0 ||
    revision.stdout.trim().toLowerCase() !== profile.toolchainRevision!.toLowerCase()
  )
    throw new Error("OpenFalcon toolchain revision mismatch.");
  const clean = spawnSync("git", ["diff", "--no-ext-diff", "--quiet", "HEAD", "--"], {
    cwd: toolchain,
  });
  if (clean.error || clean.status !== 0)
    throw new Error("OpenFalcon toolchain has modified tracked source.");
  const rootPackage = JSON.parse(await readFile(join(toolchain, "package.json"), "utf8"));
  const pluginPackage = JSON.parse(
    await readFile(join(toolchain, "packages/vite-plugin/package.json"), "utf8"),
  );
  if (
    rootPackage.name !== "openfalcon-sdk-monorepo" ||
    rootPackage.version !== "0.1.0" ||
    pluginPackage.name !== "@openfalcon/vite-plugin" ||
    pluginPackage.version !== "0.1.0"
  )
    throw new Error(
      "Supported OpenFalcon toolchain: SDK/plugin 0.1.0 at the explicitly pinned revision.",
    );
  const fromToolchain = createRequire(join(toolchain, "package.json"));
  const vite = await import(pathToFileURL(fromToolchain.resolve("vite")).href);
  const plugin = await import(
    pathToFileURL(join(toolchain, "packages/vite-plugin/dist/index.js")).href
  );
  const verifier = await import(
    pathToFileURL(join(toolchain, "packages/cli/dist/verify-amr.js")).href
  );
  if (
    typeof vite.build !== "function" ||
    typeof plugin.openfalcon !== "function" ||
    typeof plugin.packDirectoryToAmr !== "function" ||
    typeof verifier.verifyAmr !== "function"
  )
    throw new Error("OpenFalcon toolchain is not built or has incompatible exports.");

  const adapter = context.adapter
    ? createRequire(join(project, "package.json"))(context.adapter)
    : {};
  for (const method of ["prepare", "validate"]) {
    if (adapter[method] !== undefined && typeof adapter[method] !== "function")
      throw new Error(`Invalid build adapter.${method}.`);
  }
  if (adapter.prepare) await adapter.prepare(context);
  let libraries: Record<string, string> = {};
  try {
    libraries = await filesIn(join(root, "libs"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  if (Object.keys(libraries).length)
    throw new Error("OpenFalcon native libraries need a separate verified ABI adapter.");
  await access(join(root, profile.entry!));
  const manifestPath = join(root, profile.manifest!);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  if (
    !record(manifest) ||
    !record(manifest.openfalcon) ||
    typeof manifest.appName !== "string" ||
    !manifest.appName.trim() ||
    !Number.isSafeInteger(manifest.openfalcon.designHeight) ||
    Number(manifest.openfalcon.designHeight) <= 0 ||
    (manifest.openfalcon.runtime !== undefined && manifest.openfalcon.runtime !== "quickjs")
  )
    throw new Error(
      "Invalid OpenFalcon manifest: explicit appName, quickjs runtime and positive designHeight required.",
    );
  if (
    manifest.openfalcon.minApiLevel !== undefined &&
    (!Number.isSafeInteger(manifest.openfalcon.minApiLevel) ||
      Number(manifest.openfalcon.minApiLevel) < 1)
  )
    throw new Error("Invalid OpenFalcon manifest minApiLevel.");
  if (manifest.icon !== undefined && manifest.icon !== "") {
    if (
      typeof manifest.icon !== "string" ||
      manifest.icon.includes("\\") ||
      manifest.icon.includes(":") ||
      manifest.icon.split("/").some((part) => !part || part === "." || part === "..")
    )
      throw new Error("Invalid OpenFalcon icon path.");
    await access(join(root, manifest.icon));
  }
  const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  manifest.appid = pkg.appid;
  manifest.version = pkg.version;
  // The source policy is explicit, avoiding prompts and writes to the original project.
  manifest.openfalcon.openSource = profile.openSource;
  if (profile.designHeight !== undefined) manifest.openfalcon.designHeight = profile.designHeight;
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n");

  const alias = [
    { find: /^@openfalcon\/sdk$/, replacement: join(toolchain, "packages/sdk/dist/index.js") },
    {
      find: /^@openfalcon\/sdk\/(zip|sqlite|crypto|clipboard|events|dev|game)$/,
      replacement: join(toolchain, "packages/sdk/dist/$1.js").replaceAll("\\", "/"),
    },
    { find: /^@openfalcon\/ui$/, replacement: join(toolchain, "packages/ui/dist/index.js") },
  ];
  const output = join(root, ".openfalcon_");
  // OPENFALCON_DEV would silently force source mode despite an explicit BC5 profile.
  process.env.OPENFALCON_DEV = "0";
  const bundles = await vite.build({
    root,
    configFile: false,
    publicDir: false,
    resolve: { alias },
    plugins: [
      plugin.openfalcon({
        entry: profile.entry,
        manifestPath: profile.manifest,
        emitAmr: false,
        minApiLevel: profile.minApiLevel,
        openSource: profile.openSource,
      }),
    ],
    build: { outDir: output, emptyOutDir: true, sourcemap: false },
  });
  if (adapter.validate) await adapter.validate({ ...context, output });
  const files = await filesIn(output);
  // Vite reports JS names even when closeBundle has replaced them with BC5.
  for (const bundle of Array.isArray(bundles) ? bundles : [bundles]) {
    for (const chunk of bundle.output) {
      if (chunk.type !== "chunk") continue;
      const name = chunk.fileName + (profile.openSource ? "" : ".bin");
      if (!files[name]) throw new Error(`Missing OpenFalcon compiled chunk: ${name}`);
    }
  }
  if (Object.keys(files).some((name) => name.startsWith("libs/") || /\.so(?:\.|$)/.test(name)))
    throw new Error("OpenFalcon native libraries need a separate verified ABI adapter.");
  const stagedManifest = JSON.parse(await readFile(join(output, "manifest.json"), "utf8"));
  if (stagedManifest.openfalcon?.designHeight !== manifest.openfalcon.designHeight)
    throw new Error("OpenFalcon compiled manifest designHeight mismatch.");
  if (
    stagedManifest.appid !== pkg.appid ||
    stagedManifest.version !== pkg.version ||
    stagedManifest.openfalcon?.openSource !== profile.openSource ||
    stagedManifest.openfalcon?.entry !== "of_app/app.js" ||
    stagedManifest.openfalcon?.minApiLevel !==
      Math.max(profile.minApiLevel!, Number(manifest.openfalcon.minApiLevel ?? 1))
  )
    throw new Error("OpenFalcon compiled manifest identity or source policy mismatch.");
  const entry = profile.openSource ? "of_app/app.js" : "of_app/app.js.bin";
  if (!files[entry]) throw new Error(`Missing OpenFalcon entry: ${entry}`);
  const expected = new Map<string, string>();
  for (const [name, path] of Object.entries(files)) {
    const bytes = await readFile(path);
    expected.set(name, createHash("sha256").update(bytes).digest("hex"));
    if (!name.startsWith("of_app/")) continue;
    if (profile.openSource) {
      if (name.endsWith(".js.bin") || (name.endsWith(".js") && !bytes.length))
        throw new Error(`Invalid OpenFalcon source module: ${name}`);
    } else if (/\.js(?:\.map)?$/.test(name)) {
      throw new Error(`Retained OpenFalcon BC5 source: ${name}`);
    } else if (name.endsWith(".js.bin") && (bytes.length < 2 || bytes[0] !== 5)) {
      throw new Error(`Invalid OpenFalcon BC5 bytecode: ${name}`);
    }
  }
  for (const stub of ["app.js.bin", "index.js.bin"]) {
    const bytes = await readFile(join(output, stub));
    if (bytes.length < 2 || bytes[0] !== 1)
      throw new Error(`Invalid OpenFalcon BC1 fallback stub: ${stub}`);
  }
  const amr = join(root, "package.amr");
  await plugin.packDirectoryToAmr(output, amr);
  await verifyArchive(amr, expected);
  const verified = await verifier.verifyAmr(amr);
  if (
    !verified.ok ||
    verified.appId !== pkg.appid ||
    verified.version !== pkg.version ||
    verified.openSource !== profile.openSource
  )
    throw new Error(`OpenFalcon AMR verification failed: ${(verified.errors || []).join("; ")}`);
  await writeFile(
    join(root, "build-tools.json"),
    JSON.stringify({
      node: process.version,
      framework: "openfalcon",
      compiler: pluginPackage.version,
      compilerRevision: revision.stdout.trim(),
      vite: vite.version ?? null,
      mode: profile.openSource ? "source" : "bc5",
      designHeight: manifest.openfalcon.designHeight,
      fileCount: verified.fileCount,
      warnings: verified.warnings || [],
    }),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch((error) => {
    console.error(error instanceof Error ? error.stack : error);
    process.exitCode = 1;
  });
}
