// SPDX-License-Identifier: MIT
import test from "node:test";
import assert from "node:assert/strict";
import { createMiniappDeviceTools } from "dictpen-lib/miniapp-device";

const appId = "1".repeat(16);
function fixture(help) {
  const scripts = [];
  const device = createMiniappDeviceTools({
    runner(_, args) {
      if (args[0] === "devices")
        return { status: 0, stdout: "List of devices attached\nfixture device\n" };
      assert.deepEqual(args.slice(0, 3), ["-s", "fixture", "shell"]);
      const script = args[3];
      scripts.push(script);
      const stdout = script.includes("command -v")
        ? script.includes("logread")
          ? "/bin/logread"
          : "/bin/miniapp_cli"
        : script.includes("--help")
          ? script.includes("logread")
            ? "Usage: logread circular buffer"
            : `Usage: miniapp_cli\n${help}`
          : `unrelated\n9${appId}: not this ID\n${appId}: onUnload\r\r\n${appId}8: different ID`;
      return { status: 0, stdout };
    },
  }).device("fixture");
  return { device, scripts };
}
test("scope completed private log output to whole IDs without reading app files", () => {
  const { device, scripts } = fixture();
  assert.throws(() => device.appLogs("bad"), { code: "EINVAL" });
  assert.equal(scripts.length, 0);
  const receipt = device.appLogs(appId);
  assert.deepEqual(receipt.lines, [`${appId}: onUnload`]);
  assert.equal(receipt.containsPrivateData, true);
  assert.equal("bytes" in receipt, false);
  assert.deepEqual(device.appLogs("2".repeat(16)).lines, []);
  assert.ok(scripts.every((s) => s.includes("logread")));
});
test("CLI help is exit evidence only, never an exit action", () => {
  for (const [text, advertised] of [
    ["miniapp_cli stop {appId}", true],
    ["miniapp_cli restart", false],
  ]) {
    const { device, scripts } = fixture(text);
    assert.deepEqual(device.exitCapability(), { supported: false, advertised, method: "in-app" });
    assert.equal(scripts.length, 2);
    assert.match(scripts.at(-1), /--help/);
  }
});
