// SPDX-License-Identifier: MIT
/** Node-only tools for stock Falcon devices. No global target or OpenFalcon fallback. */
import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, lstatSync, readFileSync, unlinkSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export type DeviceErrorCode =
  | "EINVAL"
  | "ETOOL"
  | "ETIMEDOUT"
  | "ELIMIT"
  | "EAUTH"
  | "ENODEVICE"
  | "EIO"
  | "EINTEGRITY"
  | "ENOTSUP";
export class MiniappDeviceError extends Error {
  constructor(
    public readonly code: DeviceErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "MiniappDeviceError";
  }
}
export interface ProcessOptions {
  timeout: number;
  maxBuffer: number;
  shell: false;
  windowsHide: true;
  encoding: "buffer";
  killSignal: "SIGKILL";
}
export interface ProcessResult {
  status: number | null;
  stdout?: Buffer | string | null;
  stderr?: Buffer | string | null;
  error?: unknown;
}
export type DeviceRunner = (
  command: string,
  args: string[],
  options: ProcessOptions,
) => ProcessResult;
export interface MiniappDeviceOptions {
  adbPath?: string;
  timeoutMs?: number;
  maxBytes?: number;
  runner?: DeviceRunner;
}
export interface MiniappDeviceInfo {
  serial: string;
  state: string;
  model: string | null;
  product: string | null;
}
export interface StockDeviceProfile {
  system: string;
  architecture: string;
  kernel: string;
  firmwareVersion: null;
  display: null;
  source: "device-uname";
}
export interface CliHelpEvidence {
  source: "device-cli-help";
  text: string;
  sha256: string;
  executable: string;
}
export interface LogHelpEvidence {
  source: "device-log-help";
  text: string;
  sha256: string;
  executable: string;
}
export interface PrivateDeviceSnapshot {
  bytes: Buffer;
  sha256: string;
  containsPrivateData: true;
  consistency: "verified-repeat-read" | "completed-command-output";
  source: "stock-cli-capture" | "syslog-logread";
  helpSha256: string;
  cleanup: "complete" | "not-needed";
}
const error = (code: DeviceErrorCode, message: string): never => {
  throw new MiniappDeviceError(code, message);
};
function validSerial(serial: unknown): asserts serial is string {
  if (typeof serial !== "string" || !/^[A-Za-z0-9_][A-Za-z0-9_.:-]{0,127}$/.test(serial))
    error("EINVAL", "An explicit valid device serial is required");
}
function quote(value: string) {
  return "'" + value.replace(/'/g, "'\"'\"'") + "'";
}
function text(value: ProcessResult["stdout"]): string {
  return Buffer.isBuffer(value) ? value.toString("utf8") : typeof value === "string" ? value : "";
}

/** Runner injection is for offline fixtures; production uses bounded spawnSync, never a host shell. */
export function createMiniappDeviceTools(options: MiniappDeviceOptions = {}) {
  if (!options || typeof options !== "object" || Array.isArray(options))
    return error("EINVAL", "Invalid device process configuration");
  const timeout = options.timeoutMs ?? 10000,
    maxBuffer = options.maxBytes ?? 4 * 1024 * 1024;
  const adb =
    options.adbPath ?? process.env.ADB_PATH ?? (process.platform === "win32" ? "adb.exe" : "adb");
  if (
    !Number.isInteger(timeout) ||
    timeout < 1 ||
    timeout > 120000 ||
    !Number.isInteger(maxBuffer) ||
    maxBuffer < 1024 ||
    maxBuffer > 64 * 1024 * 1024 ||
    typeof adb !== "string" ||
    !adb.length ||
    /[\0\r\n]/.test(adb) ||
    (options.runner !== undefined && typeof options.runner !== "function")
  )
    error("EINVAL", "Invalid device process configuration");
  const runner: DeviceRunner =
    options.runner ?? ((command, args, config) => spawnSync(command, args, config));
  function exec(args: string[], allowFailure = false) {
    let result: ProcessResult;
    try {
      result = runner(adb, args, {
        timeout,
        maxBuffer,
        shell: false,
        windowsHide: true,
        encoding: "buffer",
        killSignal: "SIGKILL",
      });
    } catch {
      return error("EIO", "Device process failed");
    }
    if (
      !result ||
      typeof result !== "object" ||
      (result.status !== null && !Number.isInteger(result.status)) ||
      [result.stdout, result.stderr].some(
        (value) =>
          value !== undefined &&
          value !== null &&
          typeof value !== "string" &&
          !Buffer.isBuffer(value),
      )
    )
      return error("EINTEGRITY", "Invalid device process receipt");
    // A timed-out/overflowed process can still have reported that authentication expired.
    // Inspect a bounded prefix before classifying transport errors or decoding whole output.
    const authLimit = Math.min(maxBuffer, 8192);
    const prefix = (value: ProcessResult["stdout"]) =>
      Buffer.isBuffer(value)
        ? value.subarray(0, authLimit).toString("utf8")
        : typeof value === "string"
          ? value.slice(0, authLimit)
          : "";
    // Inventory rows describe independent serials, not a failure of the selected device.
    const out = prefix(result.stdout);
    const inventory = args[0] === "devices" && /^List of devices attached\s*$/m.test(out);
    const auth = /login with ['"]?adb shell auth|device unauthorized|unauthorized device/i;
    if (auth.test(prefix(result.stderr)) || (!inventory && auth.test(out)))
      return error("EAUTH", "Device requires interactive authentication");
    const code = (result.error as NodeJS.ErrnoException | undefined)?.code;
    if (result.error)
      error(
        code === "ETIMEDOUT"
          ? "ETIMEDOUT"
          : code === "ENOBUFS"
            ? "ELIMIT"
            : code === "ENOENT"
              ? "ETOOL"
              : "EIO",
        "Device process failed",
      );
    const byteLength = (value: ProcessResult["stdout"]) =>
      Buffer.isBuffer(value)
        ? value.length
        : typeof value === "string"
          ? value.length > maxBuffer
            ? value.length
            : Buffer.byteLength(value)
          : 0;
    if (byteLength(result.stdout) + byteLength(result.stderr) > maxBuffer)
      error("ELIMIT", "Device output exceeds limit");
    const bytes = Buffer.isBuffer(result.stdout) ? result.stdout : Buffer.from(text(result.stdout));
    const stdout = bytes.toString("utf8"),
      stderr = text(result.stderr);
    if (result.status !== 0 && !allowFailure) error("EIO", "Device command failed");
    return { stdout, stderr, bytes, status: result.status };
  }
  function listDevices(): MiniappDeviceInfo[] {
    const { stdout } = exec(["devices", "-l"]);
    const lines = stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("* daemon"));
    if (lines.shift() !== "List of devices attached")
      return error("EINTEGRITY", "Invalid device inventory");
    const seen = new Set<string>();
    return lines.map((line) => {
      const [serial, state, ...fields] = line.split(/\s+/);
      validSerial(serial);
      if (!state || seen.has(serial)) return error("EINTEGRITY", "Invalid device inventory");
      seen.add(serial);
      return {
        serial,
        state,
        model: fields.find((field) => field.startsWith("model:"))?.slice(6) ?? null,
        product: fields.find((field) => field.startsWith("product:"))?.slice(8) ?? null,
      };
    });
  }
  function ready(serial: string) {
    const found = listDevices().find((device) => device.serial === serial);
    if (!found) return error("ENODEVICE", "Selected device is not connected");
    if (found.state === "unauthorized")
      error("EAUTH", "Device requires interactive authentication");
    if (found.state !== "device") error("ENODEVICE", "Selected device is not ready");
  }
  function device(serial: string) {
    validSerial(serial);
    ready(serial);
    function shell(words: string[], allowFailure = false) {
      ready(serial);
      return exec(["-s", serial, "shell", words.map(quote).join(" ")], allowFailure);
    }
    function locate(command: "miniapp_cli" | "logread") {
      ready(serial);
      const value = exec(
        ["-s", serial, "shell", "command -v " + quote(command)],
        true,
      ).stdout.trim();
      if (!value) return error("ENOTSUP", "Diagnostic tool is not on the device PATH");
      if (
        !value.startsWith("/") ||
        !value.endsWith("/" + command) ||
        /[\0\r\n]/.test(value) ||
        value.length > 1024
      )
        return error("EINTEGRITY", "Invalid diagnostic tool location");
      return value;
    }
    function profile(): StockDeviceProfile {
      const field = (flag: string) => {
        const value = shell(["uname", flag]).stdout.trim();
        if (!value || value.length > 256 || /[\0\r\n]/.test(value))
          return error("EINTEGRITY", "Invalid device profile field");
        return value;
      };
      return {
        system: field("-s"),
        architecture: field("-m"),
        kernel: field("-r"),
        firmwareVersion: null,
        display: null,
        source: "device-uname",
      };
    }
    function help(form: "--help" | "-h" | "help" = "--help"): CliHelpEvidence {
      if (!["--help", "-h", "help"].includes(form)) return error("EINVAL", "Invalid CLI help form");
      const executable = locate("miniapp_cli");
      const result = shell([executable, form], true);
      const text = result.stdout || result.stderr;
      if (!/miniapp_cli/i.test(text) || !/usage|help|用法|命令/i.test(text))
        return error("ENOTSUP", "No recognizable stock CLI help returned");
      return {
        source: "device-cli-help",
        text,
        sha256: createHash("sha256").update(text).digest("hex"),
        executable,
      };
    }
    function logHelp(): LogHelpEvidence {
      const executable = locate("logread");
      const result = shell([executable, "--help"], true);
      const text = result.stdout || result.stderr;
      if (!/Usage:\s*logread\b/i.test(text) || !/circular buffer/i.test(text))
        return error("ENOTSUP", "No recognizable non-follow logread contract");
      return {
        source: "device-log-help",
        text,
        sha256: createHash("sha256").update(text).digest("hex"),
        executable,
      };
    }
    function snapshotLogs(): PrivateDeviceSnapshot {
      const evidence = logHelp();
      const { bytes } = shell([evidence.executable]);
      return {
        bytes: Buffer.from(bytes),
        sha256: createHash("sha256").update(bytes).digest("hex"),
        containsPrivateData: true,
        consistency: "completed-command-output",
        source: "syslog-logread",
        helpSha256: evidence.sha256,
        cleanup: "not-needed",
      };
    }
    function capture(options?: { diagnosticScratch: true }): PrivateDeviceSnapshot {
      if (
        !options ||
        options.diagnosticScratch !== true ||
        Object.keys(options).some((key) => key !== "diagnosticScratch")
      )
        return error("EINVAL", "Capture requires diagnostic scratch opt-in");
      const evidence = help();
      if (!/^\s*miniapp_cli\s+capture\s+(?:\{path\}|PATH)\s*$/m.test(evidence.text))
        return error("ENOTSUP", "Capture syntax is not evidenced by this CLI");
      // Stock CLI requires a pathname. All device writes are confined to a new SDK-owned /tmp directory.
      shell(["test", "-d", "/tmp"]);
      const directory = "/tmp/dictpen-sdk-capture-" + randomUUID(),
        file = directory + "/frame.png";
      const pcDirectory = mkdtempSync(join(tmpdir(), "dictpen-capture-"));
      const pcFiles = [join(pcDirectory, "first.png"), join(pcDirectory, "second.png")];
      let created = false,
        authenticated = true;
      try {
        shell(["mkdir", "-m", "700", directory]);
        created = true;
        const receipt = shell([evidence.executable, "capture", file]);
        // Some stock CLIs exit zero even when the service reports a failed capture.
        if ([receipt.stdout, receipt.stderr].some((s) => /"ret"\s*:(?!\s*0\s*[,}])/.test(s)))
          return error("EIO", "Screenshot capture failed");
        const read = (destination: string) => {
          ready(serial);
          // Older stock adbd can reject exec-out. Pull has no PTY text conversion.
          exec(["-s", serial, "pull", file, destination]);
          const stat = lstatSync(destination);
          if (!stat.isFile() || stat.size > maxBuffer)
            return error("ELIMIT", "Screenshot PC snapshot exceeds limit");
          return readFileSync(destination);
        };
        const first = read(pcFiles[0]!),
          second = read(pcFiles[1]!);
        const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
        const pngEnd = Buffer.from([0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]);
        if (
          !first.equals(second) ||
          first.length < 45 ||
          !first.subarray(0, 8).equals(pngSignature) ||
          first.toString("ascii", 12, 16) !== "IHDR" ||
          !first.subarray(-12).equals(pngEnd) ||
          !first.readUInt32BE(16) ||
          !first.readUInt32BE(20) ||
          first.readUInt32BE(16) > 16384 ||
          first.readUInt32BE(20) > 16384
        )
          return error("EINTEGRITY", "Screenshot is unstable or not a bounded PNG");
        return {
          bytes: Buffer.from(first),
          sha256: createHash("sha256").update(first).digest("hex"),
          containsPrivateData: true,
          consistency: "verified-repeat-read",
          source: "stock-cli-capture",
          helpSha256: evidence.sha256,
          cleanup: "complete",
        };
      } catch (failure) {
        if (failure instanceof MiniappDeviceError && failure.code === "EAUTH")
          authenticated = false;
        if (failure instanceof MiniappDeviceError) throw failure;
        return error("EIO", "Screenshot PC snapshot failed");
      } finally {
        // Authentication loss stops all subsequent device actions, including cleanup.
        try {
          if (created && authenticated) {
            shell(["rm", "-f", file]);
            shell(["rmdir", directory]);
          }
        } finally {
          try {
            // Only the two exact files in our freshly created private directory are removed.
            for (const pcFile of pcFiles) {
              try {
                unlinkSync(pcFile);
              } catch (failure) {
                if ((failure as NodeJS.ErrnoException).code !== "ENOENT") throw failure;
              }
            }
            rmdirSync(pcDirectory);
          } catch {
            error("EIO", "Screenshot PC scratch cleanup failed");
          }
        }
      }
    }
    return Object.freeze({ serial, profile, help, logHelp, snapshotLogs, capture });
  }
  return Object.freeze({ listDevices, device });
}
