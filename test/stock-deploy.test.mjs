// SPDX-License-Identifier: MIT
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buffer } from "node:stream/consumers";
import { zip } from "compressing";
import * as sdk from "dictpen-lib/stock-deploy";
const appId = "1111111111111111";
const row = (appid) => ({
  appid,
  version: "1.0",
  installPath: `/userdisk/secondary/miniapp/data/mini_app/pkg/${appid}/a/`,
});
async function setup(t, opts = {}) {
  const dir = mkdtempSync(join(tmpdir(), "fresh-test-"));
  const file = join(dir, "test.amr");
  const archive = new zip.Stream();
  for (let i = 0; i < (opts.copies ?? 1); i++)
    archive.addEntry(Buffer.from(opts.raw ?? JSON.stringify(row(opts.id ?? appId))), {
      relativePath: "manifest.json",
    });
  const bytes = await buffer(archive);
  writeFileSync(file, bytes);
  t.after(() => {
    unlinkSync(file);
    rmdirSync(dir);
  });
  const digest = createHash("sha256").update(bytes).digest("hex");
  const calls = [];
  let present = opts.present;
  const run = (args) => {
    assert.deepEqual(args.slice(0, 2), ["-s", "fixture"]);
    const [, , op, cmd, remote] = args;
    calls.push(op === "push" ? `push ${remote}` : cmd);
    let stdout;
    if (cmd.startsWith("umask 077")) {
      stdout = opts.reserve ?? "reserved";
    } else if (op === "push") {
      assert.equal(cmd, file);
      if (opts.pushFailure) return { status: 1, stdout: "", stderr: opts.pushFailure };
      stdout = "";
    } else if (cmd.startsWith("cat ") && cmd.endsWith("/packages.json"))
      stdout =
        opts.registry ??
        JSON.stringify({ packages: [row("2222222222222222"), ...(present ? [row(appId)] : [])] });
    else if (cmd.startsWith("cat ") && cmd.endsWith("/manifest.json"))
      stdout = JSON.stringify(opts.manifest ?? row(appId));
    else if (cmd.startsWith("sha256sum ")) {
      stdout = `${opts.digest ?? digest}  ${cmd.slice(10)}`;
      if (opts.race) present = true;
    } else if (cmd.includes("grep")) stdout = opts.probe ?? "clear";
    else if (cmd.startsWith("/bin/miniapp_cli install ")) {
      present = !opts.absent;
      stdout = opts.reply ?? 'install:\r\r\n{"ret":0}';
    } else if (cmd.startsWith("/bin/miniapp_cli start ")) stdout = opts.start ?? '{"ret":0}';
    else if (cmd.startsWith("[ ! -L ")) stdout = opts.cleanup ?? "clean";
    else throw Error(`Unexpected command: ${cmd}`);
    return { stdout, stderr: "", status: 0 };
  };
  assert.equal(typeof sdk.createStockDeploy, "function");
  return { file, calls, device: sdk.createStockDeploy({ serial: "fixture", appId, run }) };
}
test("both stock backups are mandatory without a wildcard fallback", async (t) => {
  const { device, calls } = await setup(t, { probe: "" });
  assert.throws(() => device.check(), /Incomplete/);
  const script = calls.at(-1);
  assert.ok(script.includes('[ -d "$dir" ]') && script.includes('[ -f "$file" ]'));
  for (const suffix of [".bak", ".pstore-bak"])
    assert.ok(script.includes(`packages.json${suffix}`));
  assert.ok(!script.includes("packages.json.*") && script.includes('[ -s "$file" ] || exit 2'));
});
test("ambiguous root identity cannot reach a device even when the last ID matches", async (t) => {
  for (const key of ["appid", "app\\u0069d", "AppId"]) {
    const raw = `{"${key}":"2222222222222222","appid":"${appId}","version":"1.0"}`;
    const { device, calls, file } = await setup(t, { raw });
    await assert.rejects(device.install(file), /ambiguous/i);
    assert.equal(calls.length, 0);
  }
});
test("failed reservation never pushes or deletes; auth loss during push stops cleanup", async (t) => {
  for (const opts of [{ reserve: "" }, { pushFailure: "adb: device unauthorized." }]) {
    const { device, calls, file } = await setup(t, opts);
    await assert.rejects(device.install(file));
    assert.equal(
      calls.some((c) => c.startsWith("push ")),
      !!opts.pushFailure,
    );
    assert.ok(!calls.some((c) => c.includes("rm -f ") || c.includes("miniapp_cli")));
  }
});
test("partial push failure only removes its own staging file; missing cleanup receipt fails", async (t) => {
  for (const opts of [{ pushFailure: "transfer interrupted" }, { cleanup: "" }]) {
    const { device, calls, file } = await setup(t, opts);
    await assert.rejects(device.install(file));
    const remote = calls.find((c) => c.startsWith("push ")).slice(5);
    const dir = remote.slice(0, -8);
    assert.equal(calls.at(-1), `[ ! -L ${dir} ] && rm -f ${remote} && rmdir ${dir} && echo clean`);
  }
});
test("expired authentication prevents even staging cleanup", async (t) => {
  const { device, calls, file } = await setup(t, {
    reply: "login with 'adb shell auth' to continue",
  });
  await assert.rejects(device.install(file), /authentication/);
  assert.match(calls.at(-1), /miniapp_cli install/);
});
test("check is read-only and distinguishes registration from orphan data", async (t) => {
  for (const opts of [{}, { present: true }, { probe: "occupied" }]) {
    const { device, calls } = await setup(t, opts);
    assert.equal(device.check().available, !opts.present && !opts.probe);
    assert.ok(calls.every((c) => c.startsWith("cat ") || c.includes("grep")));
  }
});
test("invalid inventory, auth prompt, wrong ID, duplicates and collisions never push", async (t) => {
  for (const opts of [
    { registry: "{}" },
    { registry: '{"packages":[]}' },
    { probe: "login with 'adb shell auth'" },
    { probe: "" },
    { present: true },
    { probe: "occupied" },
    { id: "2222222222222222" },
    { copies: 2 },
  ]) {
    const { device, calls, file } = await setup(t, opts);
    await assert.rejects(device.install(file));
    assert.ok(!calls.some((c) => c.startsWith("push ")));
  }
});
test("transfer mismatch or collision during staging prevents install and cleans only staging", async (t) => {
  for (const opts of [{ digest: "bad" }, { race: true }]) {
    const { device, calls, file } = await setup(t, opts);
    await assert.rejects(device.install(file));
    assert.ok(!calls.some((c) => c.includes("miniapp_cli")));
    const remote = calls.find((c) => c.startsWith("push ")).slice(5);
    assert.match(remote, /^\/tmp\/fresh-[a-f0-9-]+\/app\.amr$/);
    const dir = remote.slice(0, -8);
    assert.ok(calls.includes(`umask 077 && mkdir ${dir} && echo reserved`));
    assert.equal(calls.at(-1), `[ ! -L ${dir} ] && rm -f ${remote} && rmdir ${dir} && echo clean`);
  }
});
test("strict install receipt and independent registry/slot verification are both required", async (t) => {
  for (const opts of [
    { reply: 'start:\n{"ret":0}' },
    { reply: 'junk {"ret":0}' },
    { reply: '{"ret":1}' },
    { reply: '{"ret":"0"}' },
    { reply: '{"ret":0,"appid":"2222222222222222"}' },
    { reply: '{"ret":1,"ret":0}' },
    { absent: true },
    { manifest: { appid: appId, version: "2.0" } },
  ]) {
    const { device, file } = await setup(t, opts);
    await assert.rejects(device.install(file));
  }
});
test("plain or action-prefixed receipt; launch is always separate and explicitly names the page", async (t) => {
  for (const opts of [{}, { reply: '{"ret":0}', start: 'start:\n{"ret":0}' }]) {
    const { device, calls, file } = await setup(t, opts);
    assert.equal((await device.install(file)).version, "1.0");
    assert.ok(!calls.some((c) => c.includes(" start ")));
    assert.equal(device.start("index").ret, 0);
    assert.equal(calls.at(-1), `/bin/miniapp_cli start ${appId} index`);
    assert.throws(() => device.start("index;other"));
  }
});
test("rejects unsafe target arguments before transport", () => {
  for (const options of [
    { serial: "", appId },
    { serial: "-a", appId },
    { serial: "fixture", appId: "1;echo" },
  ])
    assert.throws(() => sdk.createStockDeploy(options), /Invalid/);
});
