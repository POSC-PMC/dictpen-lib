// SPDX-License-Identifier: MIT
import { spawnSync } from "node:child_process";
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
export const error = (code: DeviceErrorCode, message: string): never => {
  throw new MiniappDeviceError(code, message);
};
export function validSerial(serial: unknown): asserts serial is string {
  if (typeof serial !== "string" || !/^[A-Za-z0-9_][A-Za-z0-9_.:-]{0,127}$/.test(serial))
    error("EINVAL", "An explicit valid device serial is required");
}
function text(value: ProcessResult["stdout"]): string {
  return Buffer.isBuffer(value) ? value.toString("utf8") : typeof value === "string" ? value : "";
}

/** Runner injection is for offline fixtures; production uses bounded spawnSync, never a host shell. */
export function createTransport(options: MiniappDeviceOptions = {}) {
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
  return { ready, listDevices, exec, maxBuffer };
}

// Internal transport only; neither public entry exposes arbitrary shell commands.
export function stockSession(serial: string, options: MiniappDeviceOptions) {
  validSerial(serial);
  const { ready, exec } = createTransport(options);
  let authLost = false;
  function run(...args: string[]) {
    if (authLost) return error("EAUTH", "Device authentication required");
    try {
      ready(serial);
      const result = exec(["-s", serial, ...args]);
      if (/adb shell auth|unauthorized/i.test(result.stdout + result.stderr))
        return error("EAUTH", "Device authentication required");
      if (args[0] === "shell" && result.stderr)
        return error("EIO", "Unexpected device error output");
      return result.stdout.replace(/\r+\n/g, "\n").trim();
    } catch (failure) {
      if (
        failure instanceof MiniappDeviceError &&
        (failure.code === "EAUTH" || failure.code === "ENODEVICE")
      )
        authLost = true;
      throw failure;
    }
  }
  return { run, shell: (command: string) => run("shell", command), active: () => !authLost };
}
