const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");

function api(name = "build") {
  const file =
    name === "build" ? "scripts/miniapp-native.cjs" : `features/miniapp-native/scripts/${name}.cjs`;
  const entry = path.resolve(__dirname, "../..", file);
  assert.ok(fs.existsSync(entry), `Missing native helper: ${file}`);
  return require(entry);
}

function put(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
}
const hash = (data, kind = "sha256") => createHash(kind).update(data).digest("hex");

// Minimal headers for offline ABI gates, not loadable shared objects.
function elf(arch = "aarch64", type = 3) {
  const bytes = Buffer.alloc(64);
  bytes.set([0x7f, 69, 76, 70, arch === "arm" ? 1 : 2, 1, 1]);
  bytes.writeUInt16LE(type, 16);
  bytes.writeUInt16LE(arch === "arm" ? 40 : 183, 18);
  if (arch === "arm") bytes.writeUInt32LE(type === 3 ? 0x05000400 : 0x05000000, 36);
  return bytes;
}

function archive(...objects) {
  const parts = [Buffer.from("!<arch>\n")];
  for (const bytes of objects) {
    parts.push(
      Buffer.from("member.o/".padEnd(48) + String(bytes.length).padEnd(10) + "`\n"),
      bytes,
    );
    if (bytes.length % 2) parts.push(Buffer.from("\n"));
  }
  return Buffer.concat(parts);
}

function fixture(t, arch = "aarch64") {
  const base = path.resolve(__dirname, "../../build/native-port");
  fs.mkdirSync(base, { recursive: true });
  const project = fs.mkdtempSync(path.join(base, "test project-"));
  t.after(() => {
    assert.equal(path.dirname(project), base);
    assert.match(path.basename(project), /^test project-[a-zA-Z0-9]{6}$/);
    fs.rmSync(project, { recursive: true });
  });
  const root = path.join(project, "stage");
  const arm = arch === "arm";
  const penws = {
    source: "src/client.c",
    quickjsInclude: "qjs",
    opensslInclude: "include",
    opensslLib: "lib",
    compiler: [process.execPath, "compiler.cjs"],
    triple: arm ? "arm-linux-gnueabihf.2.23" : "aarch64-linux-gnu.2.17",
    ...(arm ? { cpu: "generic+v7a", opensslLink: "static", opensslLicense: "NOTICE" } : {}),
  };
  for (const name of [
    penws.source,
    "qjs/quickjs.h",
    "include/openssl/ssl.h",
    "include/openssl/opensslconf.h",
    "NOTICE",
  ]) {
    put(path.join(project, name), name);
  }
  for (const name of ["libssl", "libcrypto"]) {
    put(
      path.join(project, "lib", name + (arm ? ".a" : ".so.1.1")),
      arm ? archive(elf(arch, 1)) : elf(),
    );
  }
  put(
    path.join(project, "compiler.cjs"),
    [
      'const fs = require("node:fs");',
      "const args = process.argv.slice(2);",
      'fs.writeFileSync("args.json", JSON.stringify(args));',
      `fs.writeFileSync(args[args.indexOf("-o") + 1], Buffer.from("${elf(arch).toString("hex")}", "hex"));`,
    ].join("\n"),
  );
  return {
    project,
    root,
    target: arm ? "cvi" : "x7p",
    profile: { arch, quickjs: "20200705", bigNum: false, penws },
  };
}

function bundle(root) {
  const cert = {};
  for (const directory of ["libs", "assets"]) {
    const base = path.join(root, directory);
    if (fs.existsSync(base))
      fs.cpSync(base, path.join(root, ".falcon_", directory), { recursive: true });
  }
  const built = path.join(root, ".falcon_");
  for (const relative of fs.readdirSync(built, { recursive: true })) {
    const file = path.join(built, relative);
    if (fs.statSync(file).isDirectory()) continue;
    const data = fs.readFileSync(file);
    cert[relative.replaceAll("\\", "/")] = { size: data.length, md5: hash(data, "md5") };
  }
  put(path.join(built, "manifest.json"), JSON.stringify({ cert }));
}

function keyboard(c) {
  c.profile.penws.cloudKeyboard = true;
  c.profile.keyboard = {
    module: "input",
    library: "input.so",
    sha256: hash(elf()),
    resources: [{ source: "NOTICE", path: "assets/rime/licenses/NOTICE", sha256: hash("NOTICE") }],
  };
  put(path.join(c.project, "input.so"), elf());
}

test("host entry exposes the Falcon adapter hooks", () => {
  const build = api();
  assert.equal(typeof build.prepareNative, "function");
  assert.equal(typeof build.validateNative, "function");
  assert.equal(build.prepare, build.prepareNative);
  assert.equal(build.validate, build.validateNative);
});

test("shared build binds the explicit C source, includes, profile and both library copies", async (t) => {
  const build = api(),
    c = fixture(t);
  const report = await build.prepareNative(c);
  bundle(c.root);
  assert.deepEqual(await build.validateNative(c), report);
  assert.ok(!JSON.stringify(report).includes(c.project.replaceAll("\\", "\\\\")));
  const args = JSON.parse(fs.readFileSync(path.join(c.project, "args.json")));
  assert.ok(args.includes(path.join(c.project, "src/client.c")));
  assert.ok(args.includes(path.join(c.project, "lib/libssl.so.1.1")));
  c.profile.penws.triple = "aarch64-linux-gnu.2.28";
  await assert.rejects(build.validateNative(c), /profile/i);
  c.profile.penws.triple = "aarch64-linux-gnu.2.17";
  for (const name of [
    "src/client.c",
    "include/openssl/opensslconf.h",
    "qjs/quickjs.h",
    "lib/libcrypto.so.1.1",
  ]) {
    const file = path.join(c.project, name),
      bytes = fs.readFileSync(file);
    fs.appendFileSync(file, "change");
    await assert.rejects(build.validateNative(c), /input/i);
    put(file, bytes);
  }
  const lib = "libs/arm64/libjsapi_penws.so";
  fs.appendFileSync(path.join(c.root, ".falcon_", lib), "change");
  await assert.rejects(build.validateNative(c), /mismatch|changed/i);
  fs.appendFileSync(path.join(c.root, lib), "change");
  await assert.rejects(build.validateNative(c), /mismatch|changed/i);
});

test("ARM static build applies CPU, export map and license checks", async (t) => {
  const build = api(),
    c = fixture(t, "arm");
  await build.prepareNative(c);
  bundle(c.root);
  await build.validateNative(c);
  const args = JSON.parse(fs.readFileSync(path.join(c.project, "args.json")));
  assert.ok(args.includes("-mcpu=generic+v7a"));
  const map = args.find((arg) => arg.startsWith("-Wl,--version-script=")).split("=")[1];
  assert.match(fs.readFileSync(map, "utf8"), /global: custom_init_jsapis; local: \*;/);
  const license = path.join(c.root, ".falcon_/licenses/OpenSSL.txt");
  assert.equal(fs.readFileSync(license, "utf8"), "NOTICE");
  const manifest = path.join(c.root, ".falcon_/manifest.json");
  const data = JSON.parse(fs.readFileSync(manifest));
  delete data.cert["licenses/OpenSSL.txt"];
  put(manifest, JSON.stringify(data));
  await assert.rejects(build.validateNative(c), /cert/i);
  fs.appendFileSync(license, "changed");
  await assert.rejects(build.validateNative(c), /license/i);
});

test("default build uses the installed module source", async (t) => {
  const build = api(),
    c = fixture(t);
  delete c.profile.penws.source;
  await build.prepareNative(c);
  const args = JSON.parse(fs.readFileSync(path.join(c.project, "args.json")));
  assert.ok(
    args.includes(path.resolve(__dirname, "../../features/miniapp-native/native/ws/penws.c")),
  );
});

test("a physical package copy resolves all host subpaths and rejects source drift", async (t) => {
  const c = fixture(t);
  const sdk = path.resolve(__dirname, "../..");
  const installed = path.join(c.project, "node_modules/dictpen-lib");
  const pkg = JSON.parse(fs.readFileSync(path.join(sdk, "package.json")));
  put(path.join(installed, "package.json"), JSON.stringify(pkg));
  for (const name of pkg.files.filter((value) => value.includes("miniapp-native"))) {
    for (const file of fs.globSync(name, { cwd: sdk })) {
      fs.cpSync(path.join(sdk, file), path.join(installed, file), { recursive: true });
    }
  }
  const local = require("node:module").createRequire(path.join(installed, "probe.cjs"));
  for (const id of ["build", "keyboard-build", "verify-libs"]) {
    const specifier = "dictpen-lib/miniapp-native/" + id;
    assert.ok(local.resolve(specifier).startsWith(installed + path.sep));
    local(specifier);
  }
  const build = local("dictpen-lib/miniapp-native/build");
  delete c.profile.penws.source;
  await build.prepareNative(c);
  bundle(c.root);
  await build.validateNative(c);
  fs.appendFileSync(path.join(installed, "features/miniapp-native/native/ws/penws.c"), "\n");
  await assert.rejects(build.validateNative(c), /inputs changed/i);
});

test("invalid ABI, opt-in or missing source fails before staging", async (t) => {
  const build = api(),
    c = fixture(t);
  for (const patch of [{ arch: "x64" }, { quickjs: "20210327" }, { bigNum: true }]) {
    await assert.rejects(
      build.prepareNative({ ...c, profile: { ...c.profile, ...patch } }),
      /ABI|QuickJS/,
    );
  }
  c.profile.penws.cloudKeyboard = true;
  await assert.rejects(build.prepareNative({ ...c, target: "different" }), /x7p/i);
  delete c.profile.penws.cloudKeyboard;
  c.profile.penws.source = "missing.c";
  await assert.rejects(build.prepareNative(c), /source/i);
  assert.ok(!fs.existsSync(c.root));
});

test("reject malformed archives, non-relocatable objects and mismatched later members", async (t) => {
  const build = api(),
    c = fixture(t, "arm");
  for (const data of [
    Buffer.from("!<arch>\n"),
    archive(elf("arm")),
    archive(elf("arm", 1), elf("aarch64", 1)),
    archive(elf("arm", 1)).subarray(0, 90),
  ]) {
    put(path.join(c.project, "lib/libcrypto.a"), data);
    await assert.rejects(build.prepareNative(c), /archive|ELF/i);
  }
  assert.ok(!fs.existsSync(c.root));
});

test("compiler failure or no output never certifies a stale library", async (t) => {
  const build = api(),
    c = fixture(t);
  put(path.join(c.root, "libs/arm64/libjsapi_penws.so"), elf());
  for (const status of [23, 0]) {
    c.profile.penws.compiler = [process.execPath, "-e", `process.exit(${status})`, "--"];
    await assert.rejects(build.prepareNative(c), /compiler|ENOENT|output/i);
    assert.ok(!fs.existsSync(path.join(c.root, "build/penws.json")));
  }
});

test("library verification enforces ELF type, class, endian, machine and ARM hard float", (t) => {
  const { verifyLibraries } = api("verify-libs"),
    { root } = fixture(t);
  const name = "libs/arm/libjsapi_penws.so";
  put(path.join(root, name), elf("arm"));
  assert.deepEqual(verifyLibraries(root, null, "arm"), { [name]: hash(elf("arm")) });
  assert.throws(() => verifyLibraries(root, null, "arm", ["../outside"]), /module/i);
  for (const offset of [0, 4, 5, 16, 18, 37]) {
    const bytes = elf("arm");
    bytes[offset] = 0;
    put(path.join(root, name), bytes);
    assert.throws(() => verifyLibraries(root, null, "arm"), /ELF/);
  }
});

test("keyboard validates external pins, both staged copies and manifest certificates", async (t) => {
  const build = api(),
    c = fixture(t);
  keyboard(c);
  await build.prepareNative(c);
  bundle(c.root);
  await build.validateNative(c);
  const stage = path.join(c.root, ".falcon_"),
    asset = c.profile.keyboard.resources[0].path;
  for (const file of [
    path.join(c.project, "NOTICE"),
    path.join(c.root, asset),
    path.join(stage, asset),
  ]) {
    put(file, "changed");
    await assert.rejects(build.validateNative(c), /changed|mismatch/i);
    put(file, "NOTICE");
  }
  const manifest = path.join(stage, "manifest.json");
  const data = JSON.parse(fs.readFileSync(manifest));
  data.cert[asset].md5 = "0".repeat(32);
  put(manifest, JSON.stringify(data));
  await assert.rejects(build.validateNative(c), /cert/i);
});

test("standalone keyboard rejects unpinned assets, traversal and non-directory stage parents", async (t) => {
  const helper = api("keyboard-build"),
    c = fixture(t);
  keyboard(c);
  c.profile.keyboard.sha256 = "0".repeat(64);
  await assert.rejects(helper.prepareKeyboard(c), /mismatch/i);
  keyboard(c);
  for (const name of [
    "assets/rime/../bad",
    "assets/rime/..\\bad",
    "libs/arm64/bad",
    "assets/rime/name:stream",
  ]) {
    c.profile.keyboard.resources[0].path = name;
    await assert.rejects(helper.prepareKeyboard(c), /path/i);
  }
  assert.ok(!fs.existsSync(c.root));
  keyboard(c);
  const outside = path.join(c.project, "outside"),
    assets = path.join(c.root, "assets");
  fs.mkdirSync(outside);
  fs.mkdirSync(c.root);
  try {
    fs.symlinkSync(outside, assets, process.platform === "win32" ? "junction" : "dir");
  } catch (err) {
    if (!["EPERM", "EACCES", "EISDIR", "ENOTSUP"].includes(err.code)) throw err;
    // Some Windows volumes disallow junction creation; still exercise the same lstat guard.
    t.diagnostic(`No directory links (${err.code}); using a regular file as the invalid parent`);
    put(assets, "not a directory");
  }
  await assert.rejects(helper.prepareKeyboard(c), /symlink|directory/i);
  assert.ok(!fs.existsSync(path.join(outside, "rime")));
});
