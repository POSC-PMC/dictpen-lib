import { cp, mkdir, mkdtemp, readFile, writeFile, rm, lstat } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { resolve, join, dirname, relative, isAbsolute } from "node:path";
import { publishArtifact } from "./publish.js";
import { fileURLToPath } from "node:url";
import { readFeature } from "./features.js";
import { checkNativePolicy, verifyNativeReceipt, bindFeatureEntries } from "./platform.js";

export interface BuildProfile {
  arch: "arm" | "aarch64";
  quickjs: string;
  bigNum: boolean;
  nativeTarget?: string;
  nativeAbi?: string;
  jsTarget?: string;
  [key: string]: unknown;
}
export interface BuildContext {
  project: string;
  root: string;
  target: string;
  profile: BuildProfile;
  falcon: string;
}
export interface BuildOptions {
  target?: string;
  all?: boolean;
  node?: string;
  falconCli?: string;
  appid?: string;
}
const sdkRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const namePattern = /^[a-zA-Z0-9_-]+$/;
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

function localPath(project: string, value: unknown, label: string): string {
  if (
    typeof value !== "string" ||
    !value ||
    isAbsolute(value) ||
    value.includes("\\") ||
    value.split("/").some((part) => part === "..")
  )
    throw new Error(`Invalid ${label} path.`);
  const path = resolve(project, value);
  if (!relative(project, path) || relative(project, path).startsWith(".."))
    throw new Error(`Invalid ${label} path.`);
  return path;
}

async function requireIgnored(project: string, path: string): Promise<void> {
  const tracked = spawnSync("git", ["rev-parse", "--is-inside-work-tree"], {
    cwd: project,
    encoding: "utf8",
  });
  if (tracked.status !== 0) return;
  const result = spawnSync("git", ["check-ignore", "--no-index", "--quiet", path], {
    cwd: project,
  });
  if (result.status !== 0)
    throw new Error(`Build output must be Git-ignored: ${relative(project, path)}`);
}

export async function buildProject(
  projectPath: string,
  options: BuildOptions = {},
): Promise<string[]> {
  const project = resolve(projectPath);
  const config = JSON.parse(await readFile(join(project, "dictpen-lib.json"), "utf8"));
  const pkg = JSON.parse(await readFile(join(project, "package.json"), "utf8"));
  if (options.appid !== undefined) pkg.appid = options.appid;
  if (
    !Array.isArray(config.features) ||
    new Set(config.features).size !== config.features.length ||
    config.features.some(
      (f: unknown) => typeof f !== "string" || !/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(f),
    )
  )
    throw new Error("Invalid configuration: features.");
  const native: string[] = [];
  for (const feature of config.features as string[]) {
    if ((await readFeature(sdkRoot, feature)).native) native.push(feature);
  }
  const build = config.build;
  if (!record(build) || !record(build.targets) || !Object.keys(build.targets).length)
    throw new Error("No build targets configured.");
  if (options.all && options.target) throw new Error("Select either --target or --all.");
  const selected = options.all ? Object.keys(build.targets) : [options.target];
  if (
    selected.some(
      (id) => !id || !namePattern.test(id) || !Object.hasOwn(build.targets as object, id),
    )
  )
    throw new Error("Select a configured target with --target or --all.");
  const inputs = build.inputs ?? ["src", ...(pkg.icon ? [pkg.icon] : []), "tsconfig.json"];
  if (!Array.isArray(inputs)) throw new Error("Invalid build inputs.");
  const sources = inputs.map((input) => {
    const path = localPath(project, input, "input");
    if (["build", "dist", "node_modules", ".git", "libs"].includes(String(input).split("/")[0]!))
      throw new Error("Invalid build input directory.");
    return { path, name: String(input) };
  });
  const adapter =
    build.adapter === undefined ? undefined : localPath(project, build.adapter, "adapter");
  if (
    !/^[0-9]{10,20}$/.test(pkg.appid) ||
    typeof pkg.version !== "string" ||
    !/^[0-9A-Za-z._-]+$/.test(pkg.version)
  )
    throw new Error("Invalid application appid/version.");
  const node = options.node ?? process.env.PENSDK_NODE18 ?? process.execPath;
  const version = spawnSync(node, ["--version"], { encoding: "utf8" });
  if (version.error || version.status !== 0) throw new Error(`Node unavailable: ${node}`);
  if (!/^v18\./.test(version.stdout.trim()))
    throw new Error("Falcon requires Node 18; use --node or PENSDK_NODE18.");
  let entry = options.falconCli ?? process.env.PENSDK_AIOT_CLI;
  if (!entry) {
    const fromProject = createRequire(join(project, "package.json"));
    try {
      entry = join(dirname(fromProject.resolve("aiot-vue-cli/package.json")), "src/cli.js");
    } catch {
      throw new Error("Falcon compiler not found; install aiot-vue-cli or set --falcon-cli.");
    }
  }
  const falcon = resolve(dirname(resolve(entry)), "..");
  const falconPkg = JSON.parse(await readFile(join(falcon, "package.json"), "utf8"));
  if (falconPkg.name !== "aiot-vue-cli" || falconPkg.version !== "1.0.32")
    throw new Error("Supported Falcon compiler: aiot-vue-cli 1.0.32.");
  for (const id of selected as string[]) {
    const profile = build.targets[id];
    if (
      !record(profile) ||
      !["arm", "aarch64"].includes(String(profile.arch)) ||
      typeof profile.quickjs !== "string" ||
      !/^\d{8}$/.test(profile.quickjs) ||
      typeof profile.bigNum !== "boolean"
    )
      throw new Error(`Invalid target profile: ${id}`);
    if (
      profile.nativeTarget !== undefined &&
      (typeof profile.nativeTarget !== "string" || !namePattern.test(profile.nativeTarget))
    )
      throw new Error(`Invalid native target: ${id}`);
    if (
      profile.jsTarget !== undefined &&
      (typeof profile.jsTarget !== "string" || !namePattern.test(profile.jsTarget))
    )
      throw new Error(`Invalid JS target: ${id}`);
    checkNativePolicy(build, profile, native);
  }
  for (const source of sources) await lstat(source.path);
  await requireIgnored(project, join(project, "build/.dictpen-output-check"));
  const name = `${pkg.appid}.${pkg.version.replaceAll(".", "_")}.amr`;
  for (const target of selected as string[]) {
    const destination = join(project, "dist/device", target, name);
    await requireIgnored(project, destination);
    await requireIgnored(project, destination + ".json");
    await requireIgnored(project, join(dirname(destination), ".dictpen-publish-check/file"));
  }
  await mkdir(join(project, "build"), { recursive: true });
  const outputs: string[] = [];
  const failures: string[] = [];
  for (const target of selected as string[]) {
    let root: string | undefined;
    try {
      const profile = build.targets[target] as unknown as BuildProfile;
      const nativeRoot =
        build.nativeRoot === undefined
          ? join(sdkRoot, "dist/native")
          : localPath(project, build.nativeRoot, "nativeRoot");
      root = await mkdtemp(join(project, "build", `dictpen-${target}-`));
      await requireIgnored(project, join(root, "package.json"));
      for (const source of sources)
        await cp(source.path, join(root, source.name), {
          recursive: true,
          filter: async (sourcePath) => {
            if ((await lstat(sourcePath)).isSymbolicLink())
              throw new Error(`Symlink build input: ${sourcePath}`);
            return true;
          },
        });
      await writeFile(
        join(root, "package.json"),
        JSON.stringify(
          {
            ...pkg,
            dictpenTarget: target,
            quickjs: { version: profile.quickjs, bigNum: profile.bigNum },
          },
          null,
          2,
        ),
      );
      await writeFile(join(root, "dictpen-lib.json"), JSON.stringify(config, null, 2));
      await bindFeatureEntries(sdkRoot, root, config.features, profile.jsTarget ?? target);
      // Source resolution can walk to project/node_modules even on filesystems without links.
      const theme = join(project, "node_modules/falcon-ui");
      try {
        await cp(theme, join(root, "node_modules/falcon-ui"), {
          recursive: true,
          dereference: true,
        });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
      if (native.length) {
        if (!profile.nativeTarget) throw new Error(`Native target required for ${target}.`);
        await mkdir(join(root, "libs"), { recursive: true });
        for (const feature of native) {
          const name = `libjsapi_dictpenlib_${feature}.so`;
          const binary = join(nativeRoot, profile.nativeTarget, name);
          // Native compilation is a separate explicit toolkit action, never an app-build side effect.
          if (!(await lstat(binary)).isFile())
            throw new Error(`Missing native library: ${feature}`);
          const verifiedBytes = await verifyNativeReceipt(binary, profile);
          await writeFile(join(root, "libs", name), verifiedBytes);
        }
      }
      const context = { project, root, target, profile, falcon, adapter };
      const contextPath = join(root, "build-context.json");
      await writeFile(contextPath, JSON.stringify(context));
      console.log(`Building ${target} (${profile.arch}, QuickJS ${profile.quickjs})`);
      const worker = fileURLToPath(new URL("./falcon-build.js", import.meta.url));
      const result = spawnSync(node, [worker, contextPath], {
        cwd: root,
        stdio: "inherit",
        env: { ...process.env, DICTPEN_TARGET: target },
      });
      if (result.error || result.status !== 0)
        throw new Error(
          `Falcon build failed for ${target}${result.error ? ": " + result.error.message : ""}.`,
        );
      const directory = join(project, "dist/device", target);
      const destination = join(directory, name);
      const data = await readFile(join(root, "package.amr"));
      const report = {
        target,
        arch: profile.arch,
        quickjs: profile.quickjs,
        bigNum: profile.bigNum,
        jsTarget: profile.jsTarget ?? target,
        nativeAbi: native.length ? profile.nativeAbi : null,
        appid: pkg.appid,
        version: pkg.version,
        sha256: createHash("sha256").update(data).digest("hex"),
        tools: JSON.parse(await readFile(join(root, "build-tools.json"), "utf8")),
      };
      await publishArtifact(join(root, "package.amr"), destination, report, (path) =>
        requireIgnored(project, path),
      );
      outputs.push(destination);
      console.log(`Built ${target}: ${destination}`);
    } catch (error) {
      failures.push(`${target}: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      if (root)
        await rm(root, { recursive: true, force: true }).catch((error) =>
          console.warn(`Build cleanup: ${error.message}`),
        );
    }
  }
  if (failures.length) throw new Error(failures.join("\n"));
  return outputs;
}
