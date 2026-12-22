// SPDX-License-Identifier: MIT
/** Node-only tools for stock Falcon devices. No global target or OpenFalcon fallback. */
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, lstatSync, readFileSync, unlinkSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  createTransport,
  validSerial,
  error,
  MiniappDeviceError,
  type MiniappDeviceOptions,
} from "./transport.js";
export {
  MiniappDeviceError,
  type DeviceErrorCode,
  type DeviceRunner,
  type MiniappDeviceInfo,
  type MiniappDeviceOptions,
  type ProcessOptions,
  type ProcessResult,
} from "./transport.js";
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
function quote(value: string) {
  return "'" + value.replace(/'/g, "'\"'\"'") + "'";
}
/** Runner injection is for offline fixtures; production uses bounded spawnSync, never a host shell. */
export function createMiniappDeviceTools(options: MiniappDeviceOptions = {}) {
  const { ready, listDevices, exec, maxBuffer } = createTransport(options);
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
    function appLogs(appId: string) {
      if (typeof appId !== "string" || !/^\d{16}$/.test(appId))
        return error("EINVAL", "Invalid application ID");
      const { bytes, sha256, helpSha256 } = snapshotLogs();
      const matches = new RegExp(`(?:^|[^0-9])${appId}(?![0-9])`);
      const lines = bytes
        .toString("utf8")
        .split(/\r*\n/)
        .filter((line) => matches.test(line));
      return { lines, containsPrivateData: true as const, sourceSha256: sha256, helpSha256 };
    }
    function exitCapability() {
      const advertised = /^\s*miniapp_cli[ \t]+(?:exit|stop|close)\b/m.test(help().text);
      return { supported: false, advertised, method: "in-app" } as const;
    }
    return Object.freeze({
      serial,
      profile,
      help,
      logHelp,
      snapshotLogs,
      capture,
      appLogs,
      exitCapability,
    });
  }
  return Object.freeze({ listDevices, device });
}
