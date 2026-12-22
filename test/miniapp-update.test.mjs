// SPDX-License-Identifier: MIT
import test from "node:test";
import assert from "node:assert/strict";
import { zip } from "compressing";
import { buffer } from "node:stream/consumers";
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync, existsSync, unlinkSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as sdk from "dictpen-lib/miniapp-device/update";
const appId = "1".repeat(16),
  appName = "sample";
const pkg = `/userdisk/secondary/miniapp/data/mini_app/pkg/${appId}/`;
const hash = (b, alg = "sha256") => createHash(alg).update(b).digest("hex");
async function fixture(t, o = {}) {
  const base = mkdtempSync(join(tmpdir(), "sdk-update-"));
  const backupDir = join(base, "backup");
  t.after(() => {
    for (const name of [
      "old.amr",
      "new.amr",
      "backup/data.tar",
      "backup/old.amr",
      "backup/receipt.json",
    ]) {
      const path = join(base, name);
      if (existsSync(path)) unlinkSync(path);
    }
    if (existsSync(backupDir)) rmdirSync(backupDir);
    rmdirSync(base);
  });
  async function amr(version, id) {
    const files = {
      "app.js.bin": Buffer.from("code-" + version),
      "app_icon.png": Buffer.from("icon"),
    };
    const cert = Object.fromEntries(
      Object.entries(files).map(([name, b]) => [name, { size: b.length, md5: hash(b, "md5") }]),
    );
    if (o.badCert) cert["app.js.bin"].md5 = "bad";
    if (o.noIconCert) delete cert["app_icon.png"];
    if (o.badIconCert) cert["app_icon.png"].md5 = "bad";
    files["manifest.json"] = Buffer.from(JSON.stringify({ appid: id, appName, version, icon: o.icon, cert }));
    const stream = new zip.Stream();
    for (const [relativePath, b] of Object.entries(files)) stream.addEntry(b, { relativePath });
    const bytes = await buffer(stream),
      file = join(base, version === "0.3.0" ? "old.amr" : "new.amr");
    writeFileSync(file, bytes);
    return { version, files, file, bytes };
  }
  const old = await amr("0.3.0", appId),
    fresh = await amr(o.version ?? "0.4.0", o.id ?? appId);
  const calls = [];
  let current = old;
  const runner = (_, args, config) => {
    if (args[0] === "devices")
      return { status: 0, stdout: "List of devices attached\nfixture device\n" };
    const [flag, serial, op, cmd, dest] = args;
    assert.equal(flag, "-s");
    assert.equal(config.shell, false);
    assert.equal(serial, "fixture");
    calls.push(op === "shell" ? cmd : op);
    let stdout = "";
    if (op === "pull") writeFileSync(dest, o.corrupt ? "bad" : "snapshot");
    else if (op === "push") {
      assert.equal(cmd, fresh.file);
      if (o.corruptDuringPush) writeFileSync(join(backupDir, "data.tar"), "damaged");
    } else if (cmd.startsWith("cat "))
      stdout = JSON.stringify({
        packages: [
          { appid: appId, packageDir: pkg, installPath: pkg + "a/", version: current.version },
        ],
      });
    else if (cmd.includes("pidof miniapp")) stdout = o.busy ? "busy" : "idle";
    else if (cmd.startsWith("sha256sum ") && cmd.includes("/a/"))
      stdout = Object.entries(current.files)
        .map(([n, b]) => `${o.mismatch ? "bad" : hash(b)}  ${pkg}a/${n}`)
        .join("\n");
    else if (cmd.includes("tar -cf"))
      stdout =
        o.snapshotReply ??
        (o.unstable
          ? ""
          : hash(o.changed || (o.race && calls.includes("push")) ? "changed" : "snapshot"));
    else if (cmd.startsWith("sha256sum ")) stdout = o.transfer ?? hash(fresh.bytes);
    else if (cmd.startsWith("/bin/miniapp_cli install ")) {
      if (!o.noChange) current = fresh;
      stdout = o.reply ?? 'install:\r\r\n{"ret":0}';
    } else if (cmd.startsWith("umask 077 && mkdir ")) stdout = o.reserve ?? "ready";
    else if (cmd.startsWith("[ ! -L ") && cmd.includes("rmdir")) stdout = "clean";
    else throw Error(cmd);
    return { status: 0, stdout, stderr: "" };
  };
  assert.equal(typeof sdk.createStockUpdate, "function");
  const d = sdk.createStockUpdate(
    { serial: "fixture", appId, appName, oldAmr: old.file, newAmr: fresh.file, backupDir },
    { runner },
  );
  return { d, calls, backupDir };
}
const exited = { exited: true };
test("stock icon may omit its certificate only for the exact declared name", async (t) => {
  const good = await fixture(t, { icon: "app_icon.png", noIconCert: true });
  assert.equal((await good.d.plan()).newVersion, "0.4.0");
  for (const o of [{ noIconCert: true }, { icon: "app_icon.png", badIconCert: true },
    { icon: "other.png", noIconCert: true }]) {
    const bad = await fixture(t, o);
    await assert.rejects(bad.d.plan(), /certificate/);
    assert.deepEqual(bad.calls, []);
  }
});
test("plan cannot write; requires explicit exit and stable old slot", async (t) => {
  const { d, calls } = await fixture(t);
  assert.equal((await d.plan()).oldVersion, "0.3.0");
  await assert.rejects(d.backup(), /exit/);
  await assert.rejects(d.install(exited));
  assert.ok(calls.every((c) => /^(cat |sha256sum )|pidof/.test(c)));
  for (const o of [
    { busy: true },
    { mismatch: true },
    { id: "2".repeat(16) },
    { version: "0.2.0" },
    { badCert: true },
    { unstable: true },
    { reserve: "" },
  ]) {
    const { d, calls } = await fixture(t, o);
    await assert.rejects(d.backup(exited));
    assert.ok(!calls.includes("pull"));
    if (o.reserve === "") assert.ok(!calls.some((c) => c.includes("rm -f")));
  }
});
test("copy and pull, receipt and independent post-install verification", async (t) => {
  const { d, calls, backupDir } = await fixture(t);
  await d.backup(exited);
  assert.ok(existsSync(join(backupDir, "data.tar")));
  assert.ok(calls.some((c) => c.includes("cp ") && c.includes("cmp ")));
  await assert.rejects(d.install({ exited: 1 }), /exit/);
  const result = await d.install(exited);
  assert.equal(result.dataUnchanged, true);
  assert.equal(result.version, "0.4.0");
  assert.equal((await d.verify()).version, "0.4.0");
  assert.equal(calls.filter((c) => c.includes("miniapp_cli install")).length, 1);
  assert.ok(!calls.some((c) => /uninstall|miniapp_cli start|injectKey/.test(c)));
});
test("backup or live data change blocks upload", async (t) => {
  const o = {};
  const { d, calls, backupDir } = await fixture(t, o);
  await d.backup(exited);
  o.changed = true;
  await assert.rejects(d.install(exited), /changed/);
  o.changed = false;
  writeFileSync(join(backupDir, "data.tar"), "invalid");
  await assert.rejects(d.install(exited));
  assert.ok(!calls.includes("push"));
  const bad = await fixture(t, { corrupt: true });
  await assert.rejects(bad.d.backup(exited));
  assert.ok(!existsSync(join(bad.backupDir, "receipt.json")));
});
test("new data during staging or a bad transfer blocks installation", async (t) => {
  for (const o of [{ race: true }, { transfer: "bad" }, { corruptDuringPush: true }]) {
    const { d, calls } = await fixture(t, o);
    await d.backup(exited);
    await assert.rejects(d.install(exited));
    assert.ok(calls.includes("push"));
    assert.ok(!calls.some((c) => c.includes("miniapp_cli install")));
  }
});
test("ambiguous snapshot output is not a verified backup", async (t) => {
  const { d, calls } = await fixture(t, { snapshotReply: hash("snapshot") + "\ntruncated" });
  await assert.rejects(d.backup(exited), /snapshot/);
  assert.ok(!calls.includes("pull"));
});
test("an ambiguous installation cannot be replayed through the same handle", async (t) => {
  const { d, calls } = await fixture(t, { reply: "pending", noChange: true });
  await d.backup(exited);
  await assert.rejects(d.install(exited));
  await assert.rejects(d.install(exited), /verify/i);
  assert.equal(calls.filter((c) => c.includes("miniapp_cli install")).length, 1);
});
test("auth loss stops all commands and false success is not accepted", async (t) => {
  const { d, calls } = await fixture(t, { reply: "login with 'adb shell auth'" });
  await d.backup(exited);
  await assert.rejects(d.install(exited), /authentication/);
  assert.match(calls.at(-1), /miniapp_cli install/);
  for (const o of [
    { noChange: true },
    { reply: '{"ret":1,"ret":0}' },
    { reply: '{"ret":0,"appid":"wrong"}' },
    { reply: 'start:\n{"ret":0}' },
  ]) {
    const bad = await fixture(t, o);
    await bad.d.backup(exited);
    await assert.rejects(bad.d.install(exited));
  }
});
