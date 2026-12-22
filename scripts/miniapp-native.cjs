"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const {
  checkElf,
  checkArchive,
  hash,
  libraryPath,
} = require("../features/miniapp-native/scripts/verify-libs.cjs");
const {
  checkProfile,
  directory,
  stage,
  verifyCopies,
} = require("../features/miniapp-native/scripts/stage.cjs");
const {
  prepareKeyboard,
  validateKeyboard,
} = require("../features/miniapp-native/scripts/keyboard-build.cjs");

const receipt = "build/penws.json";
const notice = "licenses/OpenSSL.txt";

function configure(context) {
  checkProfile(context);
  const { project, target, profile } = context;
  const { arch, quickjs, bigNum, nativeAbi, penws: spec = {} } = profile;
  const triple =
    arch === "arm" ? /^arm-linux-gnueabihf\.\d+\.\d+$/ : /^aarch64-linux-gnu\.\d+\.\d+$/;
  if (
    !triple.test(spec.triple) ||
    (arch === "arm" && !spec.cpu) ||
    (spec.cpu !== undefined && !/^[a-zA-Z0-9._+-]+$/.test(spec.cpu))
  ) {
    throw new Error("Expected a matching versioned glibc target triple and explicit ARM CPU/FPU");
  }
  const compiler = spec.compiler ?? ["zig", "cc"];
  if (
    !Array.isArray(compiler) ||
    !compiler.length ||
    compiler.some((arg) => typeof arg !== "string" || !arg)
  ) {
    throw new Error("Expected a compiler argv array");
  }
  const link = spec.opensslLink ?? "shared";
  if (!["static", "shared"].includes(link)) throw new Error("Expected shared or static OpenSSL");
  const local = (key, fallback) => {
    const value = spec[key] ?? fallback;
    if (typeof value !== "string" || !value) throw new Error(`Set profile.penws.${key}`);
    return path.resolve(project, value);
  };
  const source = local(
    "source",
    path.resolve(__dirname, "../features/miniapp-native/native/ws/penws.c"),
  );
  const qjs = local(
    "quickjsInclude",
    path.resolve(__dirname, "../third_party/iot_miniapp_sdk/include/quickjs"),
  );
  const openssl = local("opensslInclude");
  const lib = local("opensslLib");
  const libraries = ["libssl", "libcrypto"].map((name) =>
    path.join(lib, name + (link === "static" ? ".a" : ".so.1.1")),
  );
  const license = link === "static" ? local("opensslLicense") : null;
  const keyboard = spec.cloudKeyboard === true;
  const identity = hash(JSON.stringify({ target, arch, quickjs, bigNum, nativeAbi, spec }));
  return {
    identity,
    arch,
    source,
    qjs,
    openssl,
    libraries,
    license,
    compiler,
    keyboard,
    triple: spec.triple,
    cpu: spec.cpu,
    output: libraryPath(arch, "penws"),
  };
}

function readInputs(config) {
  const { source, qjs, openssl, libraries, license, arch } = config;
  if (!fs.existsSync(source)) throw new Error("Missing penws source");
  const inputs = { source: hash(fs.readFileSync(source)) };
  for (const [key, dir, required] of [
    ["quickjs", qjs, ["quickjs.h"]],
    ["openssl", openssl, ["openssl/ssl.h", "openssl/opensslconf.h"]],
  ]) {
    for (const name of required) {
      if (!fs.existsSync(path.join(dir, name)))
        throw new Error(`Missing ${key} header: ${name}; set ${key}Include`);
    }
    function visit(prefix) {
      for (const entry of fs.readdirSync(path.join(dir, prefix)).sort()) {
        const name = prefix + entry;
        const file = path.join(dir, name);
        const stat = fs.lstatSync(file);
        if (stat.isDirectory()) visit(name + "/");
        else if (stat.isFile() || (stat.isSymbolicLink() && fs.statSync(file).isFile()))
          inputs[`${key}/${name}`] = hash(fs.readFileSync(file));
        else throw new Error(`Unexpected ${key} input: ${name}`);
      }
    }
    visit("");
  }
  for (const file of libraries) {
    const data = fs.readFileSync(file);
    (license ? checkArchive : checkElf)(data, arch, path.basename(file));
    inputs[path.basename(file)] = hash(data);
  }
  const noticeBytes = license ? fs.readFileSync(license) : null;
  if (noticeBytes && !noticeBytes.length) throw new Error("Empty OpenSSL license");
  if (noticeBytes) inputs.license = hash(noticeBytes);
  return { inputs, noticeBytes };
}

async function prepareNative(context) {
  const cfg = configure(context);
  const { inputs, noticeBytes } = readInputs(cfg);
  const { project, root } = context;
  const work = fs.mkdtempSync(path.join(directory(root, "build"), "penws-"));
  const output = path.join(work, path.basename(cfg.output));
  const [command, ...args] = cfg.compiler;
  args.push("-target", cfg.triple);
  if (cfg.cpu) args.push(`-mcpu=${cfg.cpu}`);
  args.push(
    "-std=gnu11",
    "-fPIC",
    "-shared",
    "-O2",
    "-Wall",
    "-Wextra",
    "-Werror",
    "-Wno-unused-parameter",
    "-Wno-cast-function-type-mismatch",
    "-I",
    cfg.qjs,
    "-I",
    cfg.openssl,
    cfg.source,
    ...cfg.libraries,
  );
  if (noticeBytes) {
    const map = path.join(work, "penws.exports");
    fs.writeFileSync(map, "{ global: custom_init_jsapis; local: *; };\n");
    args.push("-ldl", `-Wl,--version-script=${map}`);
  }
  args.push("-lpthread", `-Wl,-soname,${path.basename(output)}`, "-o", output);
  const result = spawnSync(command, args, {
    cwd: project,
    windowsHide: true,
    encoding: "utf8",
    timeout: 180000,
  });
  if (result.error || result.status !== 0) {
    throw new Error(
      `penws compiler failed: ${result.error?.message || result.stderr || result.status}`,
    );
  }
  const data = fs.readFileSync(output);
  checkElf(data, cfg.arch, cfg.output);
  stage(root, cfg.output, data);
  if (noticeBytes) stage(root, ".falcon_/" + notice, noticeBytes);
  if (cfg.keyboard) await prepareKeyboard(context);
  const report = {
    formatVersion: 3,
    target: context.target,
    arch: cfg.arch,
    profile: cfg.identity,
    inputs,
    output: { path: cfg.output, sha256: hash(data) },
  };
  stage(root, receipt, JSON.stringify(report, null, 2) + "\n");
  return report;
}

async function validateNative(context) {
  const cfg = configure(context);
  const { root } = context;
  const report = JSON.parse(fs.readFileSync(path.join(root, receipt), "utf8"));
  if (
    report.formatVersion !== 3 ||
    report.profile !== cfg.identity ||
    report.target !== context.target ||
    report.arch !== cfg.arch ||
    report.output.path !== cfg.output
  )
    throw new Error("Native profile changed");
  const { inputs, noticeBytes } = readInputs(cfg);
  if (JSON.stringify(inputs) !== JSON.stringify(report.inputs))
    throw new Error("Native inputs changed");
  checkElf(fs.readFileSync(path.join(root, cfg.output)), cfg.arch, cfg.output);
  verifyCopies(
    root,
    { [cfg.output]: report.output.sha256 },
    noticeBytes ? { [notice]: noticeBytes } : {},
  );
  if (cfg.keyboard) await validateKeyboard(context);
  return report;
}

module.exports = {
  prepareNative,
  validateNative,
  prepare: prepareNative,
  validate: validateNative,
};
