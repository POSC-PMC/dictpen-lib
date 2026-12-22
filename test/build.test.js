import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, writeFile, readFile, symlink, rm, readdir } from "node:fs/promises";
import { resolve, join } from "node:path";
import { createRequire } from "node:module";

test("legacy bundlers can resolve ESM feature paths without requiring their code", () => {
  assert.equal(
    createRequire(import.meta.url).resolve("dictpen-lib/core"),
    resolve("dist/features/core/index.js"),
  );
});

const cli = resolve("dist/cli/index.js");
const workerNode = process.env.PENSDK_NODE18 ?? process.execPath;
async function fixture(t) {
  await mkdir(resolve("build/tests"), { recursive: true });
  const base = await mkdtemp(resolve("build/tests/app with spaces-"));
  t.after(() => rm(base, { recursive: true, force: true, maxRetries: 3 }));
  const project = join(base, "project");
  const falcon = join(base, "falcon");
  await mkdir(join(project, "src"), { recursive: true });
  await mkdir(join(falcon, "src/libs"), { recursive: true });
  await mkdir(join(falcon, "src/steps"), { recursive: true });
  await writeFile(
    join(project, "package.json"),
    JSON.stringify({
      appid: "8000000000000996",
      version: "1.0.0",
      quickjs: { version: "20200705", bigNum: false },
    }),
  );
  await writeFile(join(project, "src/app.js"), "export default {}");
  await writeFile(join(project, "private.txt"), "must not be staged");
  await writeFile(join(project, ".gitignore"), "build/\ndist/\n");
  await mkdir(join(project, "node_modules"));
  await writeFile(
    join(project, "dictpen-lib.json"),
    JSON.stringify({
      features: ["core", "pm", "openfalcon"],
      build: {
        targets: {
          arm: { arch: "arm", quickjs: "20200705", bigNum: false },
          arm64: { arch: "aarch64", quickjs: "20200705", bigNum: false },
        },
        inputs: ["src"],
      },
    }),
  );
  await writeFile(join(falcon, "package.json"), '{"name":"aiot-vue-cli","version":"1.0.32"}');
  await writeFile(join(falcon, "src/cli.js"), 'throw Error("SDK must not invoke telemetry CLI")');
  await writeFile(
    join(falcon, "src/libs/appinfo.js"),
    `let root; exports.init=async p=>{root=p;return true}; exports.isValidRoot=()=>true; exports.getAppRoot=()=>root; exports.getFalconBuildDir=()=>require('path').join(root,'.falcon_'); exports.getBuildTempFileDir=()=>require('path').join(root,'.falcon_tmp'); exports.getAppPackageInfo=()=>require(require('path').join(root,'package.json'));`,
  );
  await writeFile(join(falcon, "src/libs/share.js"), "exports.internalModules=[]");
  await writeFile(
    join(falcon, "src/steps/build.js"),
    `module.exports=async()=>{const f=require('fs'),p=require('path'),i=require('../libs/appinfo'); if(process.cwd()!==i.getAppRoot())throw Error('wrong cwd'); if(f.existsSync(p.join(process.cwd(),'private.txt')))throw Error('copied private file'); f.writeFileSync(p.join(i.getFalconBuildDir(),'app.js'),'compiled')}`,
  );
  await writeFile(
    join(falcon, "src/steps/qjsc.js"),
    `module.exports=async()=>{const f=require('fs'),p=require('path'),i=require('../libs/appinfo');f.writeFileSync(p.join(i.getFalconBuildDir(),'app.js.bin'),'bytecode:'+i.getAppPackageInfo().dictpenTarget); f.unlinkSync(p.join(i.getFalconBuildDir(),'app.js'))}`,
  );
  await writeFile(
    join(falcon, "src/steps/manifest.js"),
    `exports.generate=async()=>{const f=require('fs'),p=require('path'),i=require('../libs/appinfo'),c=require('crypto'),pkg=i.getAppPackageInfo(),data=f.readFileSync(p.join(i.getFalconBuildDir(),'app.js.bin')); f.writeFileSync(p.join(i.getFalconBuildDir(),'manifest.json'),JSON.stringify({appid:pkg.appid,version:pkg.version,cert:{'app.js.bin':{size:data.length,md5:c.createHash('md5').update(data).digest('hex')}}}))}`,
  );
  const run = (...args) =>
    spawnSync(
      process.execPath,
      [
        cli,
        "build",
        project,
        "--node",
        workerNode,
        "--falcon-cli",
        join(falcon, "src/cli.js"),
        ...args,
      ],
      { encoding: "utf8", timeout: 120000 },
    );
  return { project, falcon, run };
}

test("build stages only declared inputs and publishes distinct packages per target", async (t) => {
  const { project, run } = await fixture(t);
  const result = run("--all");
  assert.equal(result.status, 0, result.stderr + result.stdout);
  const hashes = [];
  for (const target of ["arm", "arm64"]) {
    const output = join(project, "dist/device", target, "8000000000000996.1_0_0.amr");
    const data = await readFile(output);
    assert.equal(data.readUInt32LE(0), 0x04034b50);
    const report = JSON.parse(await readFile(output + ".json", "utf8"));
    assert.equal(report.target, target);
    assert.equal(report.quickjs, "20200705");
    hashes.push(report.sha256);
  }
  assert.notEqual(hashes[0], hashes[1]);
  assert.equal(await readFile(join(project, "private.txt"), "utf8"), "must not be staged");
});

test("explicit test appid changes only the staged application identity", async (t) => {
  const { project, run } = await fixture(t);
  const result = run("--target", "arm64", "--appid", "8000000000000995");
  assert.equal(result.status, 0, result.stderr + result.stdout);
  const report = JSON.parse(
    await readFile(join(project, "dist/device/arm64/8000000000000995.1_0_0.amr.json"), "utf8"),
  );
  assert.equal(report.appid, "8000000000000995");
  assert.equal(
    JSON.parse(await readFile(join(project, "package.json"), "utf8")).appid,
    "8000000000000996",
  );
});

test("build failure preserves the previous package and reports the failing step", async (t) => {
  const { project, falcon, run } = await fixture(t);
  const output = join(project, "dist/device/arm/8000000000000996.1_0_0.amr");
  await mkdir(join(project, "dist/device/arm"), { recursive: true });
  await writeFile(output, "last known good");
  await writeFile(
    join(falcon, "src/steps/qjsc.js"),
    'module.exports=async()=>{throw Error("qjsc fixture failure")}',
  );
  const result = run("--target", "arm");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /qjsc fixture failure/);
  assert.equal(await readFile(output, "utf8"), "last known good");
});

test("build rejects traversal and unknown targets before creating output", async (t) => {
  const { project, run } = await fixture(t);
  assert.match(run("--target", "../bad").stderr, /target/i);
  assert.match(run("--target", "missing").stderr, /target/i);
  const config = JSON.parse(await readFile(join(project, "dictpen-lib.json"), "utf8"));
  config.build.inputs = ["../private"];
  await writeFile(join(project, "dictpen-lib.json"), JSON.stringify(config));
  assert.match(run("--target", "arm").stderr, /input/i);
  await assert.rejects(readdir(join(project, "dist")), { code: "ENOENT" });
});

test("publication report failure does not replace the previous AMR", async (t) => {
  const { project, run } = await fixture(t);
  const output = join(project, "dist/device/arm/8000000000000996.1_0_0.amr");
  await mkdir(output + ".json", { recursive: true });
  await writeFile(output, "last known good");
  const result = run("--target", "arm");
  assert.notEqual(result.status, 0);
  assert.equal(await readFile(output, "utf8"), "last known good");
});

test("actual target outputs must remain ignored despite parent ignore exceptions", async (t) => {
  const { project, run } = await fixture(t);
  spawnSync("git", ["init", "--quiet"], { cwd: project });
  await writeFile(join(project, ".gitignore"), "build/\ndist/device/*\n!dist/device/arm/\n");
  const result = run("--target", "arm");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Git-ignored/);
  await assert.rejects(readFile(join(project, "dist/device/arm/8000000000000996.1_0_0.amr")), {
    code: "ENOENT",
  });
});

test("unregistered features cannot become Makefile management targets", async (t) => {
  const { project, run } = await fixture(t);
  const config = JSON.parse(await readFile(join(project, "dictpen-lib.json"), "utf8"));
  config.features = ["clean"];
  await writeFile(join(project, "dictpen-lib.json"), JSON.stringify(config));
  const result = run("--target", "arm");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Unavailable feature: clean/);
  await assert.rejects(readdir(join(project, "build")), { code: "ENOENT" });
});

test(
  "Falcon rejects a non-Node-18 runtime before staging",
  { skip: process.versions.node.startsWith("18.") },
  async (t) => {
    const { project, run } = await fixture(t);
    const result = run("--target", "arm", "--node", process.execPath);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Node 18/);
    await assert.rejects(readdir(join(project, "build")), { code: "ENOENT" });
  },
);

test("build rejects invalid certs rather than blessing modified compiled code", async (t) => {
  const { project, falcon, run } = await fixture(t);
  await writeFile(
    join(falcon, "src/steps/manifest.js"),
    `exports.generate=async()=>{const f=require('fs'),p=require('path'),i=require('../libs/appinfo');f.writeFileSync(p.join(i.getFalconBuildDir(),'manifest.json'),JSON.stringify({appid:'8000000000000996',version:'1.0.0',cert:{'app.js.bin':{size:0,md5:'bad'}}}))}`,
  );
  const result = run("--target", "arm64");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /cert/i);
  await assert.rejects(readFile(join(project, "dist/device/arm64/8000000000000996.1_0_0.amr")), {
    code: "ENOENT",
  });
});

test("native selection never invokes compilation or adds libraries by default", async (t) => {
  const { project, run } = await fixture(t);
  const config = JSON.parse(await readFile(join(project, "dictpen-lib.json"), "utf8"));
  config.features = ["helloworld"];
  await writeFile(join(project, "dictpen-lib.json"), JSON.stringify(config));
  const result = run("--target", "arm");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /nativeMode/);
  await assert.rejects(readdir(join(project, "build")), { code: "ENOENT" });
});

test("target-specific native dependencies cannot bypass receipt verification or block JS peers", async (t) => {
  const { project, run } = await fixture(t);
  const config = JSON.parse(await readFile(join(project, "dictpen-lib.json"), "utf8"));
  config.build.nativeMode = "package";
  config.build.nativeRoot = "prebuilt";
  Object.assign(config.build.targets.arm, {
    extraFeatures: ["helloworld"],
    nativeTarget: "cvi",
    nativeAbi: "armhf-glibc",
  });
  const binary = join(project, "prebuilt/cvi/libjsapi_dictpenlib_helloworld.so");
  await mkdir(join(project, "prebuilt/cvi"), { recursive: true });
  await writeFile(binary, "unverified");
  await writeFile(
    binary + ".json",
    JSON.stringify({ ...config.build.targets.arm, sha256: "mismatch" }),
  );
  await writeFile(join(project, "dictpen-lib.json"), JSON.stringify(config));
  const result = run("--all");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /arm: Native ABI\/config\/hash receipt mismatch/);
  assert.deepEqual(await readdir(join(project, "dist/device")), ["arm64"]);
  const report = JSON.parse(
    await readFile(join(project, "dist/device/arm64/8000000000000996.1_0_0.amr.json"), "utf8"),
  );
  assert.equal(report.nativeAbi, null);
  assert.deepEqual(report.features, config.features);
});

test("configured JS target enters the compiler staging and never rewrites consumer aliases", async (t) => {
  const { project, falcon, run } = await fixture(t);
  const config = JSON.parse(await readFile(join(project, "dictpen-lib.json"), "utf8"));
  config.build.targets.arm64.jsTarget = "x7p";
  const original = JSON.stringify({ pages: { index: "app.js" }, options: { alias: { app: "./app.js" } } });
  await writeFile(join(project, "src/app.json"), original);
  const infoPath = join(falcon, "src/libs/appinfo.js");
  await writeFile(infoPath, (await readFile(infoPath, "utf8")) + `
    const meta = require(require('path').resolve('src/app.json'));
    exports.getAppMeta = () => meta;
  `);
  await writeFile(join(project, "dictpen-lib.json"), JSON.stringify(config));
  for (const name of ["rollup.config.js", "rollup.config.service.js"])
    await writeFile(
      join(falcon, "src/libs", name),
      `module.exports=()=>({input:{plugins:[{name:'earlier-node-resolver',resolveId:()=>'/wrong/universal.js'}]}})`,
    );
  await writeFile(
    join(falcon, "src/steps/build.js"),
    `module.exports=async()=>{const f=require('fs'),p=require('path'),i=require('../libs/appinfo');const a=JSON.parse(f.readFileSync(p.join(process.cwd(),'src/app.json'))).options.alias;if(!a['dictpen-lib/core'].endsWith('/core/x7p/index.js'))throw Error('target override ignored');if(!a['dictpen-lib/pm'].endsWith('/pm/universal/index.js'))throw Error('universal fallback ignored');for(const name of ['rollup.config.js','rollup.config.service.js']){const c=await require('../libs/'+name)({});if(c.input.plugins[0].resolveId('dictpen-lib/core')!==a['dictpen-lib/core'])throw Error('earlier resolver bypassed target');}if(f.existsSync(p.join(process.cwd(),'libs')))throw Error('pure JS acquired native deps');f.writeFileSync(p.join(i.getFalconBuildDir(),'app.js'),'compiled')}`,
  );
  const step = join(falcon, "src/steps/build.js");
  await writeFile(step, (await readFile(step, "utf8")) + `;
    const build = module.exports;
    module.exports = async () => {
      await build();
      const meta = JSON.parse(JSON.stringify(require('../libs/appinfo').getAppMeta()));
      if (meta.options.alias.app !== './app.js' || meta.options.alias['dictpen-lib/core'])
        throw Error('Legacy metadata contains staging paths or lost application aliases');
    };
  `);
  const result = run("--target", "arm64");
  assert.equal(result.status, 0, result.stderr);
  assert.equal(await readFile(join(project, "src/app.json"), "utf8"), original);
});

test("legacy aliases cannot bypass a required device entry", async (t) => {
  const { project, falcon, run } = await fixture(t);
  for (const name of ["rollup.config.js", "rollup.config.service.js"])
    await writeFile(join(falcon, "src/libs", name), "module.exports=()=>({input:{plugins:[]}})");
  const path = join(project, "dictpen-lib.json");
  const config = JSON.parse(await readFile(path, "utf8"));
  Object.assign(config.build.targets.arm64, { jsTarget: "x7p", requiredJsOverrides: ["core"] });
  await writeFile(path, JSON.stringify(config));
  await writeFile(join(project, "src/app.json"), JSON.stringify({
    pages: { index: "app.js" }, options: { alias: { "dictpen-lib/core": "./legacy.js" } },
  }));
  const result = run("--target", "arm64");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Required SDK alias mismatch/);
});
