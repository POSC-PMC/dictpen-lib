import { cp, mkdir, mkdtemp, readFile, writeFile, rm, lstat } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { resolve, join, dirname, relative, isAbsolute } from "node:path";
import { publishArtifact } from "./publish.js";
import { fileURLToPath } from "node:url";
import { deviceFeature } from "./features.js";
import { filesIn } from "./package.js";
import { stageSDK } from "./stage-sdk.js";
import { verifyFalconCheckout } from "./falcon-toolchain.js";
import { checkNativePolicy, verifyNativeReceipt, bindFeatureEntries } from "./platform.js";

export interface BuildProfile {
  framework?: "falcon" | "openfalcon";
  appid?: string;
  extraFeatures?: string[];
  extraInputs?: string[];
  designHeight?: number;
  arch: "arm" | "aarch64";
  quickjs?: string;
  bigNum?: boolean;
  toolchain?: string;
  toolchainRevision?: string;
  typescript?: boolean;
  entry?: string;
  manifest?: string;
  openSource?: boolean;
  minApiLevel?: number;
  requiredJsOverrides?: string[];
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
  jsEntries: Record<string, string>;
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
    value.includes(":") ||
    value.includes("\\") ||
    value.split("/").some((part) => part === "..")
  )
    throw new Error(`Invalid ${label} path.`);
  const path = resolve(project, value);
  const child = relative(project, path);
  if (!child || isAbsolute(child) || child.startsWith(".."))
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

interface Input {
  name: string;
  path: string;
}

const reservedInputs = new Set([
  "build",
  "dist",
  "node_modules",
  ".git",
  "libs",
  ".falcon_",
  ".falcon_tmp",
  ".openfalcon_",
  "package.json",
  "dictpen-lib.json",
  "build-context.json",
  "build-tools.json",
  "package.amr",
]);

function targetInputs(project: string, names: unknown, shared: Input[]): Input[] {
  if (names === undefined) return [];
  if (!Array.isArray(names)) throw new Error("Invalid extraInputs list.");
  const roots = new Set<string>();
  const spelling = new Map<string, string>();
  function register(name: string, check: boolean) {
    let prefix = "";
    for (const part of name.split("/")) {
      prefix += part + "/";
      const key = prefix.toLowerCase();
      if (check && (roots.has(key) || (spelling.has(key) && spelling.get(key) !== prefix)))
        throw new Error(`Overlapping or case-conflicting extraInputs path: ${name}`);
      spelling.set(key, prefix);
    }
    roots.add(prefix.toLowerCase());
  }
  for (const source of shared) register(source.name, false);
  return names.map((name) => {
    const path = localPath(project, name, "extraInputs");
    const key = name.toLowerCase();
    if (
      name.split("/").some((part: string) => !part || /[. ]$|:/.test(part)) ||
      reservedInputs.has(key.split("/")[0]!) ||
      spelling.has(key + "/")
    )
      throw new Error(`Reserved or overlapping extraInputs path: ${name}`);
    register(name, true);
    return { name, path };
  });
}

async function digestInputs(root: string, extras: Input[]) {
  const shared = createHash("sha256");
  const extra = createHash("sha256");
  for (const [name, path] of Object.entries(await filesIn(root))) {
    const hash = extras.some((item) => name === item.name || name.startsWith(item.name + "/"))
      ? extra
      : shared;
    const content = createHash("sha256")
      .update(await readFile(path))
      .digest("hex");
    hash.update(JSON.stringify([name, content]) + "\n");
  }
  return {
    stagedDigest: shared.digest("hex"),
    extraInputsSha256: extras.length ? extra.digest("hex") : undefined,
  };
}

async function selection(names: unknown, shared: string[] = []) {
  if (
    !Array.isArray(names) ||
    new Set([...shared, ...names]).size !== shared.length + names.length ||
    names.some((f: unknown) => typeof f !== "string" || !/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(f))
  )
    throw new Error("Invalid configuration: features.");
  const native: string[] = [];
  for (const feature of names as string[]) {
    if ((await deviceFeature(sdkRoot, feature)).native) native.push(feature);
  }
  return { features: [...shared, ...names] as string[], native };
}

export async function buildProject(
  projectPath: string,
  options: BuildOptions = {},
): Promise<string[]> {
  const project = resolve(projectPath);
  const config = JSON.parse(await readFile(join(project, "dictpen-lib.json"), "utf8"));
  const pkg = JSON.parse(await readFile(join(project, "package.json"), "utf8"));
  if (options.appid !== undefined) pkg.appid = options.appid;
  const shared = await selection(config.features);
  const build = config.build;
  if (!record(build) || !record(build.targets) || !Object.keys(build.targets).length)
    throw new Error("No build targets configured.");
  if (options.all && options.target) throw new Error("Select either --target or --all.");
  const ids = Object.keys(build.targets);
  if (new Set(ids.map((id) => id.toLowerCase())).size !== ids.length)
    throw new Error("Colliding target names (case-insensitive).");
  const selected = options.all ? ids : [options.target];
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
    const name = relative(project, path).replaceAll("\\", "/");
    if (reservedInputs.has(name.split("/")[0]!.toLowerCase()))
      throw new Error("Invalid build input directory.");
    return { path, name };
  });
  const adapter =
    build.adapter === undefined ? undefined : localPath(project, build.adapter, "adapter");
  if (
    !/^[0-9]{10,20}$/.test(pkg.appid) ||
    typeof pkg.version !== "string" ||
    !/^[0-9A-Za-z._-]+$/.test(pkg.version)
  )
    throw new Error("Invalid application appid/version.");
  const plans = new Map<
    string,
    { appid: string; name: string; features: string[]; native: string[]; extras: Input[] }
  >();
  const profileErrors = new Map<string, unknown>();
  for (const id of selected as string[]) {
    try {
      const profile = build.targets[id];
      if (!record(profile) || (profile.arch !== "arm" && profile.arch !== "aarch64"))
        throw new Error(`Invalid target profile: ${id}`);
      const framework = profile.framework ?? "falcon";
      if (
        profile.designHeight !== undefined &&
        (framework !== "openfalcon" ||
          !Number.isSafeInteger(profile.designHeight) ||
          Number(profile.designHeight) <= 0)
      )
        throw new Error(`Invalid OpenFalcon designHeight: ${id}`);
      if (framework === "falcon") {
        if (
          typeof profile.quickjs !== "string" ||
          !/^\d{8}$/.test(profile.quickjs) ||
          typeof profile.bigNum !== "boolean"
        )
          throw new Error(`Invalid target profile: ${id}`);
        if (
          profile.toolchain !== undefined ||
          profile.toolchainRevision !== undefined ||
          profile.typescript !== undefined
        ) {
          if (
            typeof profile.toolchain !== "string" ||
            !profile.toolchain.trim() ||
            typeof profile.toolchainRevision !== "string" ||
            !/^[a-f0-9]{40}$/.test(profile.toolchainRevision) ||
            (profile.typescript !== undefined && typeof profile.typescript !== "boolean")
          )
            throw new Error(`Invalid Falcon toolchain: ${id}`);
        }
      } else if (framework === "openfalcon") {
        if (
          typeof profile.toolchain !== "string" ||
          !profile.toolchain.trim() ||
          typeof profile.toolchainRevision !== "string" ||
          !/^[a-f0-9]{40}$/i.test(profile.toolchainRevision) ||
          typeof profile.entry !== "string" ||
          typeof profile.manifest !== "string" ||
          typeof profile.openSource !== "boolean" ||
          !Number.isSafeInteger(profile.minApiLevel) ||
          Number(profile.minApiLevel) < 1
        )
          throw new Error(`Invalid OpenFalcon target profile: ${id}`);
        localPath(project, profile.entry, "OpenFalcon entry");
        localPath(project, profile.manifest, "OpenFalcon manifest");
        if (profile.nativeTarget !== undefined || profile.nativeAbi !== undefined)
          throw new Error(`OpenFalcon native target is not supported: ${id}`);
      } else throw new Error(`Unknown framework for ${id}: ${String(framework)}`);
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
      if (
        profile.appid !== undefined &&
        (typeof profile.appid !== "string" || !/^\d{10,20}$/.test(profile.appid))
      )
        throw new Error(`Invalid target appid: ${id}`);
      const appid = options.appid ?? profile.appid ?? pkg.appid;
      const extra = await selection(
        profile.extraFeatures === undefined ? [] : profile.extraFeatures,
        shared.features,
      );
      const native = [...shared.native, ...extra.native];
      if (framework === "openfalcon" && native.length)
        throw new Error(
          "OpenFalcon native features require a separate verified ABI adapter; only JavaScript features are supported.",
        );
      checkNativePolicy(build, profile, native);
      plans.set(id, {
        appid,
        name: `${appid}.${pkg.version.replaceAll(".", "_")}.amr`,
        features: extra.features,
        native,
        extras: targetInputs(project, profile.extraInputs, sources),
      });
    } catch (error) {
      profileErrors.set(id, error);
    }
  }
  for (const source of sources) await lstat(source.path);
  await requireIgnored(project, join(project, "build/.dictpen-output-check"));
  for (const [target, { name }] of plans) {
    const destination = join(project, "dist/device", target, name);
    await requireIgnored(project, destination);
    await requireIgnored(project, destination + ".json");
    await requireIgnored(project, join(dirname(destination), ".dictpen-publish-check/file"));
  }
  const outputs: string[] = [];
  const failures: string[] = [];
  let inputsSha256: string | undefined;
  const sourceRevision = spawnSync("git", ["rev-parse", "HEAD"], {
    cwd: project,
    encoding: "utf8",
  });
  const sourceState = spawnSync(
    "git",
    ["status", "--porcelain", "--untracked-files=normal", "--", "."],
    { cwd: project, encoding: "utf8" },
  );
  for (const target of selected as string[]) {
    let root: string | undefined;
    try {
      if (profileErrors.has(target)) throw profileErrors.get(target);
      const { appid, name, features, native, extras } = plans.get(target)!;
      const profile = build.targets[target] as unknown as BuildProfile;
      const framework = profile.framework ?? "falcon";
      const jsTarget = profile.jsTarget ?? (framework === "falcon" ? target : "universal");
      let node = process.execPath,
        falcon = "";
      if (framework === "falcon") {
        if (profile.toolchain) {
          if (Number(process.versions.node.split(".")[0]) < 22)
            throw new Error("Pinned Falcon requires Node 22+.");
          falcon = resolve(project, profile.toolchain);
          verifyFalconCheckout(falcon, profile.toolchainRevision!);
        } else {
          node = options.node ?? process.env.PENSDK_NODE18 ?? process.execPath;
          if (!isAbsolute(node) && (node.includes("/") || node.includes("\\")))
            node = resolve(node);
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
              throw new Error(
                "Falcon compiler not found; install aiot-vue-cli or set --falcon-cli.",
              );
            }
          }
          falcon = resolve(dirname(resolve(entry)), "..");
        }
        const falconPkg = JSON.parse(await readFile(join(falcon, "package.json"), "utf8"));
        if (falconPkg.name !== "aiot-vue-cli" || falconPkg.version !== "1.0.32")
          throw new Error("Supported Falcon compiler: aiot-vue-cli 1.0.32.");
      }
      const nativeRoot =
        build.nativeRoot === undefined
          ? join(sdkRoot, "dist/native")
          : localPath(project, build.nativeRoot, "nativeRoot");
      await mkdir(join(project, "build"), { recursive: true });
      root = await mkdtemp(join(project, "build", `dictpen-${target}-`));
      await requireIgnored(project, join(root, "package.json"));
      for (const source of [...sources, ...extras]) {
        // cp's filter sees the selected root and descendants, not its parents.
        let parent = project;
        for (const part of source.name.split("/").slice(0, -1)) {
          parent = join(parent, part);
          if ((await lstat(parent)).isSymbolicLink())
            throw new Error(`Symlink build input: ${parent}`);
        }
        await cp(source.path, join(root, source.name), {
          recursive: true,
          filter: async (sourcePath) => {
            if ((await lstat(sourcePath)).isSymbolicLink())
              throw new Error(`Symlink build input: ${sourcePath}`);
            return true;
          },
        });
      }
      const { stagedDigest, extraInputsSha256 } = await digestInputs(root, extras);
      inputsSha256 ??= stagedDigest;
      if (stagedDigest !== inputsSha256)
        throw new Error("Shared build inputs changed during this build; rerun the matrix.");
      await writeFile(
        join(root, "package.json"),
        JSON.stringify(
          {
            ...pkg,
            appid,
            dictpenTarget: target,
            ...(framework === "falcon"
              ? { quickjs: { version: profile.quickjs, bigNum: profile.bigNum } }
              : {}),
          },
          null,
          2,
        ),
      );
      await writeFile(
        join(root, "dictpen-lib.json"),
        JSON.stringify({ ...config, features }, null, 2),
      );
      const jsEntries = await stageSDK(root, features, jsTarget, profile.requiredJsOverrides);
      if (framework === "falcon" && !profile.toolchain)
        await bindFeatureEntries(sdkRoot, root, features, jsTarget, jsEntries);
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
      const context = { project, root, target, profile, falcon, adapter, jsEntries };
      const contextPath = join(root, "build-context.json");
      await writeFile(contextPath, JSON.stringify(context));
      console.log(`Building ${target} (${framework}, ${profile.arch})`);
      const worker = fileURLToPath(
        new URL(
          framework === "falcon" ? "./falcon-build.js" : "./openfalcon-build.js",
          import.meta.url,
        ),
      );
      const result = spawnSync(node, [worker, contextPath], {
        cwd: root,
        stdio: "inherit",
        env: { ...process.env, DICTPEN_TARGET: target },
      });
      if (result.error || result.status !== 0)
        throw new Error(
          `${framework} build failed for ${target}${result.error ? ": " + result.error.message : ""}.`,
        );
      const directory = join(project, "dist/device", target);
      const destination = join(directory, name);
      const data = await readFile(join(root, "package.amr"));
      const report = {
        target,
        arch: profile.arch,
        quickjs: profile.quickjs,
        bigNum: profile.bigNum,
        framework,
        features,
        jsTarget,
        jsEntries,
        inputsSha256,
        extraInputsSha256,
        sourceRevision: sourceRevision.status === 0 ? sourceRevision.stdout.trim() : null,
        sourceDirty: sourceState.status === 0 ? sourceState.stdout.trim().length > 0 : null,
        ...(framework === "openfalcon"
          ? { openSource: profile.openSource, bytecode: profile.openSource ? "source" : "bc5" }
          : {}),
        nativeTarget: profile.nativeTarget,
        nativeAbi: native.length ? profile.nativeAbi : null,
        appid,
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
        await rm(root, { recursive: true, force: true, maxRetries: 3 }).catch((error) =>
          console.warn(`Build cleanup: ${error.message}`),
        );
    }
  }
  if (failures.length) throw new Error(failures.join("\n"));
  return outputs;
}
