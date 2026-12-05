// @ts-check
import * as assert from "uvu/assert";
import * as os from "dictpen-lib/os";
import { suite, test } from "../test-framework/registry";

export const osTests = suite("OS", () => {
  test("os-import", "OS module import", () => {
    assert.is(os.EOL, "\n");
    assert.is(os.platform(), "linux");
    assert.is(os.type(), "Linux");
    assert.is(typeof os.networkInterfaces, "function");
    assert.is(typeof os.userInfo, "function");
    assert.is(typeof os.getPriority, "function");
    assert.is(typeof os.setPriority, "function");
  });
  test("os-system", "OS system information", () => {
    for (const fn of [os.arch, os.release, os.version, os.machine, os.hostname, os.homedir, os.tmpdir]) {
      const value = fn();
      assert.is(typeof value, "string");
      assert.ok(value.length > 0);
    }
    assert.ok(["LE", "BE"].includes(os.endianness()));
    assert.ok(os.availableParallelism() > 0);
    assert.ok(os.totalmem() > 0);
    assert.ok(os.freemem() >= 0);
    assert.ok(os.uptime() >= 0);
    assert.is(os.loadavg().length, 3);
    assert.ok(os.loadavg().every((value) => typeof value === "number" && value >= 0));
  });
  test("os-user", "OS user information", () => {
    const user = os.userInfo();
    assert.ok(typeof user.username === "string" && user.username.length > 0);
    assert.ok(typeof user.homedir === "string" && user.homedir.length > 0);
    assert.is(typeof user.shell, "string");
    assert.ok(Number.isInteger(user.uid) && user.uid >= 0);
    assert.ok(Number.isInteger(user.gid) && user.gid >= 0);
  });
  test("os-network", "OS network interfaces", () => {
    const interfaces = os.networkInterfaces();
    assert.ok(interfaces && typeof interfaces === "object");
    Object.keys(interfaces).forEach((name) => {
      assert.ok(Array.isArray(interfaces[name]));
      interfaces[name].forEach((item) => {
        assert.ok(item.family === "IPv4" || item.family === "IPv6");
        assert.is(typeof item.address, "string");
        assert.is(typeof item.netmask, "string");
        assert.is(typeof item.mac, "string");
        assert.is(typeof item.internal, "boolean");
        assert.ok(item.cidr === null || typeof item.cidr === "string");
        if (item.family === "IPv6") assert.is(typeof item.scopeid, "number");
      });
    });
  });
  test("os-priority", "OS process priority", () => {
    const priority = os.getPriority();
    assert.ok(Number.isInteger(priority) && priority >= -20 && priority <= 19);
    os.setPriority(priority);
    assert.is(os.getPriority(), priority);
    assert.throws(() => os.setPriority(20), RangeError);
  });
});
