// SPDX-License-Identifier: MIT
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { writeFileSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import { createMiniappDeviceTools } from "../dist/features/miniapp-device/index.js";

const serial = "fixture-device";
const output = (stdout = "", status = 0, extra = {}) => ({
  stdout: Buffer.from(stdout),
  stderr: Buffer.alloc(0),
  status,
  ...extra,
});
const failure = (code) => (error) => error.code === code && !error.message.includes("private");
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=",
  "base64",
);
function fixture(overrides = {}) {
  const calls = [];
  const tools = createMiniappDeviceTools({
    adbPath: "fixture-adb",
    timeoutMs: 250,
    maxBytes: 4096,
    runner(command, args, options) {
      calls.push({ command, args, options });
      if (args[0] === "devices")
        return (
          overrides.devices?.() ??
          output(
            `List of devices attached\n${serial} device product:test model:Fixture\nother-device device\n`,
          )
        );
      if (args[2] === "exec-out") return output("", 1);
      if (args[2] === "pull") {
        writeFileSync(args.at(-1), overrides.pull?.() ?? png);
        return output();
      }
      const script = args.at(-1);
      return (
        overrides.shell?.(script) ??
        output(
          script.includes("command -v")
            ? "/usr/bin/miniapp_cli\n"
            : script.includes("'--help'")
              ? "Usage: miniapp_cli\n  help\n  status\n"
              : script.includes("'-s'")
                ? "Linux\n"
                : script.includes("'-m'")
                  ? "aarch64\n"
                  : "fixture-kernel\n",
        )
      );
    },
  });
  return { tools, calls };
}

test("enumerates all devices without ANDROID_SERIAL filtering; selects only an explicit ready serial", () => {
  const { tools, calls } = fixture();
  assert.equal(tools.listDevices().length, 2);
  assert.deepEqual(calls[0].args, ["devices", "-l"]);
  assert.throws(() => tools.device(), failure("EINVAL"));
  assert.throws(() => tools.device("missing"), failure("ENODEVICE"));
  const device = tools.device(serial);
  assert.equal(device.serial, serial);
  const profile = device.profile();
  assert.deepEqual(
    { system: profile.system, architecture: profile.architecture, kernel: profile.kernel },
    { system: "Linux", architecture: "aarch64", kernel: "fixture-kernel" },
  );
  assert.equal(profile.firmwareVersion, null);
  assert.equal(profile.display, null);
  for (const call of calls.filter((call) => call.args[0] !== "devices"))
    assert.deepEqual(call.args.slice(0, 3), ["-s", serial, "shell"]);
  assert.ok(
    !calls.some((call) => /of-agent|openfalcon|install|storage|reboot/.test(call.args.join(" "))),
  );
});

test("validates serials, time/size bounds, and CLI path before dispatch", () => {
  const { tools, calls } = fixture();
  for (const value of ["", "-s", "a;id", "a'b", "a\nb", "x".repeat(129), null])
    assert.throws(() => tools.device(value), failure("EINVAL"));
  assert.equal(calls.length, 0);
  for (const options of [
    { timeoutMs: 0 },
    { timeoutMs: 120001 },
    { maxBytes: 1 },
    { maxBytes: 64 * 1024 * 1024 + 1 },
    { adbPath: "bad\0path" },
  ])
    assert.throws(() => createMiniappDeviceTools(options), failure("EINVAL"));
  const bad = fixture({ shell: () => output("/usr/bin/miniapp_cli\nextra\n") });
  assert.throws(() => bad.tools.device(serial).help(), failure("EINTEGRITY"));
});

test("processes are bounded, shell-free on host, and errors redact process output", () => {
  const { tools, calls } = fixture();
  tools.listDevices();
  assert.deepEqual(calls[0].options, {
    timeout: 250,
    maxBuffer: 4096,
    shell: false,
    windowsHide: true,
    encoding: "buffer",
    killSignal: "SIGKILL",
  });
  for (const [error, code] of [
    [{ code: "ETIMEDOUT" }, "ETIMEDOUT"],
    [{ code: "ENOBUFS" }, "ELIMIT"],
    [{ code: "ENOENT" }, "ETOOL"],
  ]) {
    const sdk = createMiniappDeviceTools({
      runner: () => output("private credentials", 1, { error }),
    });
    assert.throws(() => sdk.listDevices(), failure(code));
  }
  const sdk = createMiniappDeviceTools({ runner: () => output("private credentials", 1) });
  assert.throws(() => sdk.listDevices(), failure("EIO"));
});

test("auth and malformed enumeration remain distinct from empty device lists", () => {
  assert.deepEqual(
    fixture({ devices: () => output("List of devices attached\n") }).tools.listDevices(),
    [],
  );
  assert.throws(
    () =>
      fixture({
        devices: () => output(`List of devices attached\n${serial} unauthorized\n`),
      }).tools.device(serial),
    failure("EAUTH"),
  );
  assert.throws(
    () => fixture({ devices: () => output("unparseable output") }).tools.listDevices(),
    failure("EINTEGRITY"),
  );
  assert.throws(
    () =>
      fixture({
        devices: () => output(`List of devices attached\n${serial} device\n${serial} device\n`),
      }).tools.listDevices(),
    failure("EINTEGRITY"),
  );
  assert.throws(
    () =>
      fixture({ shell: () => output("login with 'adb shell auth' to continue", 1) })
        .tools.device(serial)
        .profile(),
    failure("EAUTH"),
  );
});

test("an unauthorized peer does not hide the inventory or block the selected ready serial", () => {
  const { tools } = fixture({
    devices: () => output(`List of devices attached\n${serial} device\nother-device unauthorized\n`),
  });
  assert.deepEqual(tools.listDevices().map(({ state }) => state), ["device", "unauthorized"]);
  assert.equal(tools.device(serial).profile().system, "Linux");
  assert.throws(() => tools.device("other-device"), failure("EAUTH"));
});

test("CLI help is an evidence receipt and paths are POSIX quoted, never an OpenFalcon fallback", () => {
  const { tools, calls } = fixture({
    shell: (script) =>
      output(
        script.includes("command -v")
          ? "/opt/vendor's tools/miniapp_cli\n"
          : "Usage: miniapp_cli\n  capture PATH\n",
      ),
  });
  const receipt = tools.device(serial).help();
  assert.equal(receipt.source, "device-cli-help");
  assert.match(receipt.sha256, /^[a-f0-9]{64}$/);
  assert.match(receipt.text, /capture PATH/);
  const script = calls.at(-1).args.at(-1);
  assert.equal(script, "'/opt/vendor'\"'\"'s tools/miniapp_cli' '--help'");
});

test("capture requires diagnostic scratch opt-in, verified CLI syntax, unique directories, repeat reads and cleanup", () => {
  const scripts = [];
  const { tools, calls } = fixture({
    shell(script) {
      scripts.push(script);
      if (script.includes("command -v")) return output("/usr/bin/miniapp_cli\n");
      if (script.includes("'--help'")) return output("Usage:\n miniapp_cli capture {path}\n");
      if (script.includes("'capture'")) return output('capture:\r\r\n{"ret": 0}\r\r\n');
      return output();
    },
  });
  const device = tools.device(serial);
  assert.throws(() => device.capture(), failure("EINVAL"));
  assert.equal(scripts.length, 0);
  const first = device.capture({ diagnosticScratch: true });
  const second = device.capture({ diagnosticScratch: true });
  assert.deepEqual(first.bytes, png);
  assert.equal(first.consistency, "verified-repeat-read");
  assert.equal(first.containsPrivateData, true);
  assert.match(first.sha256, /^[a-f0-9]{64}$/);
  const dirs = scripts.filter((script) => script.startsWith("'mkdir' "));
  assert.equal(dirs.length, 2);
  assert.ok(dirs.every((script) => script.startsWith("'mkdir' '-m' '700' ")));
  assert.notEqual(dirs[0], dirs[1]);
  const pulls = calls.filter((call) => call.args[2] === "pull");
  assert.equal(pulls.length, 4);
  assert.ok(pulls.every((call) => !existsSync(dirname(call.args.at(-1)))));
  assert.ok(!calls.some((call) => call.args[2] === "exec-out"));
  assert.equal(scripts.filter((script) => script.startsWith("'rm' ")).length, 2);
  assert.equal(scripts.filter((script) => script.startsWith("'rmdir' ")).length, 2);
  assert.equal(second.cleanup, "complete");
});

test("capture rejects a negative CLI receipt even when adb exits successfully", () => {
  const { tools, calls } = fixture({
    shell(script) {
      if (script.includes("command -v")) return output("/bin/miniapp_cli\n");
      if (script.includes("'--help'")) return output("Usage:\n miniapp_cli capture {path}\n");
      if (script.includes("'capture'")) return output('capture:\r\r\n{"ret": -1, "error": "private"}\r\r\n');
      return output();
    },
  });
  assert.throws(() => tools.device(serial).capture({diagnosticScratch: true}), failure("EIO"));
  assert.ok(!calls.some(({ args }) => args[2] === "pull"));
  assert.ok(calls.some(({ args }) => args.at(-1).startsWith("'rmdir' ")));
});

test("capture rejects unsupported help before writes and removes temporary files on unstable bytes", () => {
  const unsupported = fixture();
  assert.throws(
    () => unsupported.tools.device(serial).capture({ diagnosticScratch: true }),
    failure("ENOTSUP"),
  );
  assert.ok(!unsupported.calls.some((call) => /mkdir|capture'/.test(call.args.at(-1))));
  let reads = 0;
  const scripts = [];
  const fixture2 = fixture({
    pull: () => (++reads === 1 ? png : Buffer.from("private malformed frame")),
    shell(script) {
      scripts.push(script);
      if (script.includes("command -v")) return output("/usr/bin/miniapp_cli\n");
      if (script.includes("'--help'")) return output("Usage:\n miniapp_cli capture {path}\n");
      return output();
    },
  });
  assert.throws(
    () => fixture2.tools.device(serial).capture({ diagnosticScratch: true }),
    failure("EINTEGRITY"),
  );
  assert.ok(
    scripts.some((script) => script.startsWith("'rm' ")) &&
      scripts.some((script) => script.startsWith("'rmdir' ")),
  );
});

test("log snapshots require actual logread help and return bounded private process-output receipts", () => {
  const scripts = [];
  const { tools } = fixture({
    shell(script) {
      scripts.push(script);
      if (script.includes("command -v")) return output("/sbin/logread\n");
      if (script.includes("'--help'"))
        return output(
          "Usage: logread [-f]\nShow messages from syslogd's circular buffer\n -f Follow output\n",
        );
      return output("fixture log output\n");
    },
  });
  const snapshot = tools.device(serial).snapshotLogs();
  assert.equal(snapshot.bytes.toString(), "fixture log output\n");
  assert.equal(snapshot.consistency, "completed-command-output");
  assert.equal(snapshot.containsPrivateData, true);
  assert.equal(scripts.at(-1), "'/sbin/logread'");
  assert.ok(!scripts.some((script) => /'-f'|mkdir|install|storage/.test(script)));
  const missing = fixture({ shell: () => output("", 1) });
  assert.throws(() => missing.tools.device(serial).snapshotLogs(), failure("ENOTSUP"));
});

test("real stalled and oversized child processes are terminated and mapped without raw output", () => {
  const timeout = createMiniappDeviceTools({
    timeoutMs: 150,
    runner: (_command, _args, config) =>
      spawnSync(process.execPath, ["-e", "setInterval(()=>{},1000)"], config),
  });
  assert.throws(() => timeout.listDevices(), failure("ETIMEDOUT"));
  const oversized = createMiniappDeviceTools({
    maxBytes: 1024,
    runner: (_command, _args, config) =>
      spawnSync(process.execPath, ["-e", 'process.stdout.write("private".repeat(10000))'], config),
  });
  assert.throws(() => oversized.listDevices(), failure("ELIMIT"));
});

test("malformed process receipts are structured failures and auth stops capture cleanup", () => {
  const bad = createMiniappDeviceTools({ runner: () => undefined });
  assert.throws(() => bad.listDevices(), failure("EINTEGRITY"));
  const scripts = [];
  const { tools } = fixture({
    shell(script) {
      scripts.push(script);
      if (script.includes("command -v")) return output("/usr/bin/miniapp_cli\n");
      if (script.includes("'--help'")) return output("Usage:\n miniapp_cli capture {path}\n");
      if (script.includes("'capture'")) return output("login with 'adb shell auth' to continue", 1);
      return output();
    },
  });
  assert.throws(() => tools.device(serial).capture({ diagnosticScratch: true }), failure("EAUTH"));
  assert.ok(!scripts.some((script) => script.startsWith("'rm' ") || script.startsWith("'rmdir' ")));
});

test("bounded authentication evidence outranks timeout or overflow and prevents further device cleanup", () => {
  for (const code of ["ETIMEDOUT", "ENOBUFS"]) {
    const scripts = [];
    const { tools } = fixture({
      shell(script) {
        scripts.push(script);
        if (script.includes("command -v")) return output("/usr/bin/miniapp_cli\n");
        if (script.includes("'--help'")) return output("Usage:\n miniapp_cli capture {path}\n");
        if (script.includes("'capture'"))
          return output(
            "login with 'adb shell auth' to continue\n" +
              "private".repeat(code === "ENOBUFS" ? 100000 : 0),
            null,
            { error: { code } },
          );
        return output();
      },
    });
    assert.throws(
      () => tools.device(serial).capture({ diagnosticScratch: true }),
      failure("EAUTH"),
    );
    assert.ok(
      !scripts.some((script) => script.startsWith("'rm' ") || script.startsWith("'rmdir' ")),
    );
  }
});
