// SPDX-License-Identifier: MIT
import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { zip } from "compressing";

const roots = [
  "/userdata/miniapp",
  "/userdisk/secondary/miniapp",
  "/userdisk/miniapp",
  "/userdisk/miniapp/recovery",
].map((base) => `${base}/data/mini_app/pkg`);
const registry = `${roots[0]}/packages.json`;
const resources = "/etc/miniapp/resources";
const indexes = [
  `${registry}.bak`,
  `${registry}.pstore-bak`,
  `${roots[3]}/packages.json`,
  `${resources}/local_packages.json`,
  `${resources}/local_packages_thirdparty.json`,
];
const limit = 128 * 1024 * 1024;

// JSON.parse keeps the last key; the stock reader may take the first one.
// Scan only validated JSON and only root keys (including escaped spellings).
function parseRoot(text: string) {
  const value = JSON.parse(text);
  const keys = new Set<string>();
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "{" || c === "[") depth++;
    else if (c === "}" || c === "]") depth--;
    else if (c === '"') {
      const start = i;
      while (text[++i] !== '"') if (text[i] === "\\") i++;
      if (depth !== 1) continue;
      let next = i + 1;
      while (/\s/.test(text.charAt(next))) next++;
      if (text[next] !== ":") continue;
      const key = JSON.parse(text.slice(start, i + 1)).toLowerCase();
      if (keys.has(key) || key.includes("\0")) throw Error("Ambiguous JSON key");
      keys.add(key);
    }
  }
  return value;
}

// Read the root manifest without extracting any archive paths to the host.
async function inspect(file: string, appId: string) {
  const stat = statSync(file);
  if (!stat.isFile() || stat.size > limit) throw Error("Invalid AMR file");
  const source = readFileSync(file);
  const names = new Set<string>();
  const parts: Buffer[] = [];
  let total = 0,
    size = 0;
  await new Promise<void>((done, fail) => {
    const archive = new zip.UncompressStream({ source });
    archive.on("error", fail).on("finish", done);
    archive.on("entry", ({ name, type }, stream, next) => {
      stream.on("error", fail);
      if (
        names.size >= 8192 ||
        names.has(name) ||
        /[\\\0]|^\/|\/\/|(^|\/)\.{1,2}(\/|$)/.test(name)
      ) {
        stream.destroy();
        return fail(Error("Invalid or duplicate AMR entry"));
      }
      names.add(name);
      if (type === "directory") return next();
      stream
        .on("data", (chunk) => {
          if (!Buffer.isBuffer(chunk)) return stream.destroy(Error("Expected binary AMR entry"));
          total += chunk.length;
          if (name === "manifest.json") {
            size += chunk.length;
            parts.push(chunk);
          }
          if (size > 4 * 1024 * 1024 || total > limit)
            stream.destroy(Error("AMR size limit exceeded"));
        })
        .on("end", next);
    });
  });
  const mf = parseRoot(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(parts)));
  if (mf?.appid !== appId || typeof mf.version !== "string" || !mf.version)
    throw Error("AMR identity mismatch");
  return {
    version: mf.version as string,
    sha256: createHash("sha256").update(source).digest("hex"),
  };
}

export interface StockDeployOptions {
  serial: string;
  appId: string;
  /** Transport injection for offline testing. Receives the complete argv including -s. */
  run?: (args: string[]) => {
    status: number | null;
    stdout: string;
    stderr: string;
    error?: unknown;
  };
}

/** Stock X7 Pro layout, single writer. No upgrade, uninstall, implicit start or input injection. */
export function createStockDeploy({ serial, appId, run }: StockDeployOptions) {
  if (
    typeof serial !== "string" ||
    !/^[A-Za-z0-9_][A-Za-z0-9_.:-]{0,127}$/.test(serial) ||
    typeof appId !== "string" ||
    !/^\d{16}$/.test(appId)
  )
    throw Error("Invalid stock deployment target");
  let authLost = false;
  function execute(...args: string[]) {
    if (authLost) throw Error("Device authentication required");
    const argv = ["-s", serial, ...args];
    const r = run
      ? run(argv)
      : spawnSync("adb", argv, {
          encoding: "utf8",
          shell: false,
          windowsHide: true,
          timeout: 30000,
          maxBuffer: 4 * 1024 * 1024,
          killSignal: "SIGKILL",
        });
    if (
      /login with ['"]?adb shell auth|device unauthorized|unauthorized device/i.test(
        r.stdout + r.stderr,
      )
    ) {
      authLost = true;
      throw Error("Device authentication required");
    }
    if (
      r.error ||
      r.status !== 0 ||
      typeof r.stdout !== "string" ||
      (args[0] === "shell" && r.stderr)
    )
      throw Error("Device command failed");
    return r.stdout.replace(/\r+\n/g, "\n").trim();
  }
  const shell = (cmd: string) => execute("shell", cmd);
  function inventory() {
    const text = shell(`cat ${registry}`);
    const rows: unknown = parseRoot(text)?.packages;
    if (
      !Array.isArray(rows) ||
      !rows.length ||
      !rows.every((p) => typeof p?.appid === "string" && p.appid) ||
      !rows.some(
        (p) => typeof p.installPath === "string" && p.installPath.startsWith(`${roots[1]}/`),
      )
    )
      throw Error("Unknown stock inventory");
    const matches = rows.filter((p) => p.appid === appId);
    if (matches.length > 1) throw Error("Ambiguous registration");
    return { row: matches[0], reserved: text.includes(appId) };
  }
  function check() {
    const { row, reserved } = inventory();
    if (row || reserved) return { available: false, registered: !!row };
    // Missing roots and inaccessible indexes are not evidence of a free ID.
    const result = shell(
      [
        `for dir in ${roots.join(" ")} ${resources}/presetpkgs; do`,
        '  [ -d "$dir" ] && [ -r "$dir" ] && [ -x "$dir" ] || exit 2',
        `  for item in "$dir"/${appId} "$dir"/${appId}.amr; do`,
        '    if [ -e "$item" ] || [ -L "$item" ]; then echo occupied; exit; fi',
        "  done",
        "done",
        `for file in ${indexes.join(" ")}; do`,
        '  [ -f "$file" ] && [ -s "$file" ] || exit 2',
        `  grep -Fq ${appId} "$file"; case $? in 0) echo occupied; exit;; 1) :;; *) exit 2;; esac`,
        "done",
        "echo clear",
      ].join("\n"),
    );
    if (result !== "clear" && result !== "occupied") throw Error("Incomplete stock probe");
    return { available: result === "clear", registered: false };
  }
  function installed() {
    const { row } = inventory();
    if (
      !row ||
      !roots
        .slice(0, 2)
        .some((root) => ["a", "b"].some((slot) => row.installPath === `${root}/${appId}/${slot}/`))
    )
      throw Error("Missing or unknown installed slot");
    const manifest = parseRoot(shell(`cat ${row.installPath}manifest.json`));
    if (
      manifest?.appid !== appId ||
      typeof manifest.version !== "string" ||
      !manifest.version ||
      manifest.version !== row.version
    )
      throw Error("Installed identity mismatch");
    return { appId, version: manifest.version as string };
  }
  function cli(action: "install" | "start", args: string) {
    const text = shell(`/bin/miniapp_cli ${action} ${args}`);
    const prefix = `${action}:\n`;
    let receipt;
    try {
      receipt = parseRoot(text.startsWith(prefix) ? text.slice(prefix.length) : text);
    } catch {
      throw Error(`Unknown ${action} receipt; inspect device state before retrying`);
    }
    if (receipt?.ret !== 0) throw Error(`Stock ${action} failed`);
    if (receipt.appid !== undefined && receipt.appid !== appId)
      throw Error(`Stock ${action} identity mismatch`);
    return { ret: 0 };
  }
  async function install(file: string) {
    const path = resolve(file);
    const { version, sha256 } = await inspect(path, appId);
    if (!check().available) throw Error("App ID occupied");
    const dir = `/tmp/fresh-${randomUUID()}`;
    const remote = `${dir}/app.amr`;
    if (shell(`umask 077 && mkdir ${dir} && echo reserved`) !== "reserved")
      throw Error("Failed to reserve staging directory");
    try {
      execute("push", path, remote);
      if (shell(`sha256sum ${remote}`).split(/\s+/)[0] !== sha256)
        throw Error("Transfer digest mismatch");
      if (!check().available) throw Error("App ID occupied after staging");
      const receipt = cli("install", remote);
      const result = installed();
      if (result.version !== version) throw Error("Installed version mismatch");
      return { ...result, ...receipt, sha256 };
    } finally {
      if (
        !authLost &&
        shell(`[ ! -L ${dir} ] && rm -f ${remote} && rmdir ${dir} && echo clean`) !== "clean"
      )
        throw Error("Incomplete staging cleanup; inspect device state before retrying");
    }
  }
  function start(page: string) {
    if (typeof page !== "string" || !/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(page))
      throw Error("Invalid entry page");
    const result = installed();
    return { ...result, page, ...cli("start", `${appId} ${page}`) };
  }
  return { check, installed, install, start };
}
