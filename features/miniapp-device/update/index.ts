// SPDX-License-Identifier: MIT
import { randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { stockSession, type MiniappDeviceOptions } from "../transport.js";
import { pack, files, digest, readPrivate, record } from "./package.js";

export interface StockUpdateOptions {
  serial: string;
  appId: string;
  appName: string;
  oldAmr: string;
  newAmr: string;
  backupDir: string;
}
type ConfirmExit = { exited: true };
type Package = Awaited<ReturnType<typeof pack>>;
const rank = (version: string) => version.split(".").reduce((v, n) => v * 1000000n + BigInt(n), 0n);

/** Existing secondary stock slot only. Requires exclusive access and normal in-app exit. */
export function createStockUpdate(
  { serial, appId, appName, oldAmr, newAmr, backupDir }: StockUpdateOptions,
  options: MiniappDeviceOptions = {},
) {
  if (
    typeof appId !== "string" ||
    !/^\d{16}$/.test(appId) ||
    typeof appName !== "string" ||
    !appName.trim() ||
    [oldAmr, newAmr, backupDir].some((path) => typeof path !== "string" || !path.trim())
  )
    throw Error("Invalid stock update target");
  const pkg = `/userdisk/secondary/miniapp/data/mini_app/pkg/${appId}/`;
  const backup = resolve(backupDir),
    archive = join(backup, "data.tar"),
    oldFile = join(backup, "old.amr"),
    receipt = join(backup, "receipt.json");
  const source = resolve(oldAmr),
    destination = resolve(newAmr);
  const { run, shell, active } = stockSession(serial, options);
  let dispatched = false;
  function checkedDigest(output: string, path: string) {
    const hash = output.slice(0, 64);
    if (!/^[a-f0-9]{64}$/.test(hash) || (output !== hash && output !== `${hash}  ${path}`))
      throw Error("Invalid snapshot or transfer digest receipt");
    return hash;
  }
  function idle() {
    const state = shell(
      `set -- $(pidof miniapp); [ "$#" = 1 ] || exit 2; p=/proc/$1; links=$(ls -l "$p/fd") || exit 2; maps=$(cat "$p/maps") || exit 2; case "$links$maps" in *${appId}*) echo busy;; *) echo idle;; esac`,
    );
    if (state !== "idle") throw Error("App handles present or unknown; confirm exit");
  }
  function installed(expected: Package) {
    const rows = record(shell("cat /userdata/miniapp/data/mini_app/pkg/packages.json")).packages;
    if (!Array.isArray(rows) || !rows.every((row) => typeof row?.appid === "string"))
      throw Error("Unknown stock inventory");
    const matches = rows.filter((row) => row.appid === appId),
      row = matches[0];
    if (
      matches.length !== 1 ||
      row.packageDir !== pkg ||
      ![pkg + "a/", pkg + "b/"].includes(row.installPath) ||
      row.version !== expected.version
    )
      throw Error("Registered slot/version mismatch");
    const lines = shell(`sha256sum ${files.map((n) => row.installPath + n).join(" ")}`).split("\n");
    if (
      lines.length !== files.length ||
      !files.every((n, i) => lines.includes(`${expected.hashes[i]}  ${row.installPath}${n}`))
    )
      throw Error("Installed contents mismatch");
    return {
      version: expected.version,
      slot: row.installPath.slice(-2, -1) as string,
      sha256: expected.sha256,
    };
  }
  async function preflight() {
    const old = await pack(source, appId, appName),
      fresh = await pack(destination, appId, appName);
    if (rank(fresh.version) <= rank(old.version)) throw Error("Expected a newer AMR");
    const { slot } = installed(old);
    idle();
    const plan = {
      appId,
      appName,
      slot,
      oldVersion: old.version,
      newVersion: fresh.version,
      oldSha256: old.sha256,
      newSha256: fresh.sha256,
    };
    return { old, fresh, plan };
  }
  function staged<T>(names: string[], action: (dir: string) => T) {
    const dir = `/tmp/stock-${randomUUID()}`;
    if (shell(`umask 077 && mkdir ${dir} && echo ready`) !== "ready")
      throw Error("Private staging failed");
    try {
      return action(dir);
    } finally {
      const paths = names.map((name) => `${dir}/${name}`).join(" ");
      if (
        active() &&
        shell(`[ ! -L ${dir} ] && rm -f ${paths} && rmdir ${dir} && echo clean`) !== "clean"
      )
        throw Error("Private staging cleanup failed");
    }
  }
  // Copy an already closed archive, then compare with a fresh read before pulling.
  function snapshot(pull: boolean) {
    idle();
    return staged(["live.tar", "copy.tar"], (tmp) => {
      const tar = `tar -cf ${tmp}/live.tar -C ${pkg} data`;
      const copy = `${tmp}/copy.tar`;
      const output = shell(
        `set -e; umask 077; [ -d ${pkg}data ] && [ ! -L ${pkg}data ] && [ ! -L ${pkg.slice(0, -1)} ] || exit 2; ${tar}; [ "$(wc -c < ${tmp}/live.tar)" -le 134217728 ] || exit 2; cp ${tmp}/live.tar ${copy}; ${tar}; cmp ${tmp}/live.tar ${copy}; sha256sum ${copy}`,
      );
      const hash = checkedDigest(output, copy);
      if (pull) {
        run("pull", copy, archive);
        if (digest(readPrivate(archive)) !== hash) throw Error("Backup digest mismatch");
      }
      idle();
      return hash;
    });
  }
  function confirm(options: ConfirmExit) {
    if (options?.exited !== true) throw Error("Confirm application exit first");
  }
  async function save(options: ConfirmExit) {
    confirm(options);
    const { old, plan } = await preflight();
    mkdirSync(backup, { mode: 0o700 });
    const write = (path: string, data: Buffer | string) =>
      writeFileSync(path, data, { flag: "wx", mode: 0o600 });
    write(oldFile, old.bytes);
    const dataSha256 = snapshot(true);
    if (digest(readPrivate(oldFile)) !== old.sha256 || installed(old).slot !== plan.slot)
      throw Error("Previous package changed");
    const result = { ...plan, dataSha256 };
    write(receipt, JSON.stringify(result));
    return result;
  }
  async function verify() {
    return installed(await pack(destination, appId, appName));
  }
  async function install(options: ConfirmExit) {
    confirm(options);
    if (dispatched) throw Error("Installation already attempted; verify independently");
    if (!lstatSync(backup).isDirectory()) throw Error("Invalid backup");
    const originalReceipt = readPrivate(receipt, 65536);
    const saved = record(originalReceipt.toString("utf8"));
    const { old, fresh, plan } = await preflight();
    function checkBackup() {
      if (dispatched) throw Error("Installation already attempted; verify independently");
      if (
        !lstatSync(backup).isDirectory() ||
        !readPrivate(receipt, 65536).equals(originalReceipt) ||
        Object.entries(plan).some(([k, v]) => saved[k] !== v) ||
        digest(readPrivate(archive)) !== saved.dataSha256 ||
        digest(readPrivate(oldFile)) !== old.sha256
      )
        throw Error("Backup mismatch");
    }
    checkBackup();
    if (snapshot(false) !== saved.dataSha256) throw Error("Data changed since backup");
    return staged(["app.amr"], (dir) => {
      const remote = `${dir}/app.amr`;
      run("push", destination, remote);
      if (checkedDigest(shell(`sha256sum ${remote}`), remote) !== fresh.sha256)
        throw Error("Staged AMR mismatch");
      checkBackup();
      if (snapshot(false) !== saved.dataSha256) throw Error("Data changed during transfer");
      if (installed(old).slot !== plan.slot) throw Error("Slot changed");
      idle();
      dispatched = true;
      const text = shell(`/bin/miniapp_cli install ${remote}`);
      const reply = record(text.replace(/^install:\n/, ""));
      if (reply.ret !== 0 || (reply.appid !== undefined && reply.appid !== appId))
        throw Error("Install receipt mismatch; verify independently");
      const result = installed(fresh);
      return { ...result, ret: 0, dataUnchanged: snapshot(false) === saved.dataSha256 };
    });
  }
  return Object.freeze({
    plan: async () => (await preflight()).plan,
    backup: save,
    install,
    verify,
  });
}
