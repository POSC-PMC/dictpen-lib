// SPDX-License-Identifier: MIT
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createStockTouch as createTouch } from "dictpen-lib/miniapp-device/touch";

function createStockTouch(target, { run }) {
  return createTouch(target, {
    runner(_, args, config) {
      if (args[0] === "devices")
        return { status: 0, stdout: `List of devices attached\n${serial} device\n` };
      assert.equal(config.shell, false);
      assert.equal(args[0], "-s");
      const reply = run(args.slice(2), args[1]);
      return reply && { status: reply.code, stdout: reply.stdout, stderr: reply.stderr };
    },
  });
}

// Never fall back to the default runner: the entire suite runs without a pen.
const serial = "offline-fixture",
  event = "/dev/input/event3";
const target = { serial, event };

test("strict serial and event path validation before transport", () => {
  let calls = 0;
  const run = () => {
    calls++;
  };
  for (const bad of ["", undefined, "-a", "a b", "test\n", "x;id", ["abc"]]) {
    assert.throws(() => createStockTouch({ serial: bad, event }, { run }), /serial/);
  }
  for (const bad of [
    "",
    undefined,
    "/dev/input/event-1",
    "/dev/input/event0;id",
    "event1",
    "/dev/input/event0\n",
    "/dev/input/event00",
    "/dev/input/event0/..",
    [event],
  ]) {
    assert.throws(() => createStockTouch({ serial, event: bad }, { run }), /event/);
  }
  assert.equal(calls, 0);
});

test("no uncalibrated taps, and authentication failure stops subsequent operations", () => {
  let calls = 0;
  const touch = createStockTouch(target, {
    run(args, selected) {
      calls++;
      assert.equal(selected, serial);
      return { ok: true, code: 0, stdout: "login with 'adb shell auth' to continue", stderr: "" };
    },
  });
  assert.throws(() => touch.tap(1, 2, { exclusive: true }), /calibrat/i);
  assert.equal(calls, 0);
  assert.throws(() => touch.inspect(), /auth/i);
  assert.throws(() => touch.inspect(), /auth|stopped/i);
  assert.equal(calls, 1);
});

const profile = { width: 936, height: 280, rawMatrix: [0, 1, 0, -1, 0, 936], sameDevice: true };
test("calibration needs explicit same-device evidence and a valid orthogonal mapping", () => {
  let calls = 0;
  for (const invalid of [
    { sameDevice: false },
    { width: "936" },
    { height: 0 },
    { width: 1e8 },
    { rawMatrix: [] },
    { rawMatrix: [0, 1, 0, -1, 0, NaN] },
    { rawMatrix: [0, 1, 0, 0, 1, 0] },
    { rawMatrix: [1, 1, 0, -1, 0, 936] },
    { rawMatrix: [0, 1, 0, -1, 0, "936"] },
  ]) {
    const touch = createStockTouch(target, {
      run() {
        calls++;
      },
    });
    assert.throws(
      () => touch.calibrate({ ...profile, ...invalid }),
      /calibrat|mapping|evidence|dimension/i,
    );
  }
  assert.equal(calls, 0);
});

test("a failed or malformed read neither leaks device output nor permits retry", () => {
  for (const reply of [
    null,
    { ok: false, code: 1, stdout: "", stderr: "private" },
    { ok: true, code: 0, stdout: "private", stderr: "" },
    Error("private"),
  ]) {
    let calls = 0;
    const touch = createStockTouch(target, {
      run() {
        calls++;
        if (reply instanceof Error) throw reply;
        return reply;
      },
    });
    assert.throws(
      () => touch.inspect(),
      (error) => !/private/.test(error.message),
    );
    assert.throws(() => touch.inspect(), /stopped/i);
    assert.equal(calls, 1);
  }
});

const observation = `arch:aarch64
elf: 127 69 76 70 2 1
bytes: 0 1 255
node:1234:d:43
Supported events:
  Event type 0 (EV_SYN)
  Event type 1 (EV_KEY)
    Event code 330 (BTN_TOUCH)
  Event type 3 (EV_ABS)
    Event code 47 (ABS_MT_SLOT)
      Value      0
      Min        0
      Max        1
    Event code 48 (ABS_MT_TOUCH_MAJOR)
      Value      0
      Min        0
      Max      255
    Event code 53 (ABS_MT_POSITION_X)
      Value      0
      Min        0
      Max      279
    Event code 54 (ABS_MT_POSITION_Y)
      Value      0
      Min        0
      Max      935
    Event code 57 (ABS_MT_TRACKING_ID)
      Value      0
      Min        0
      Max        2
    Event code 58 (ABS_MT_PRESSURE)
      Value      0
      Min        0
      Max      255
Properties:
  Property type 1 (INPUT_PROP_DIRECT)
Testing ... (interrupt to exit)
observed`;

function fixture(report = observation, tapReply = "released") {
  const commands = [];
  const touch = createStockTouch(target, {
    run([op, cmd], selected) {
      assert.equal(op, "shell");
      assert.equal(selected, serial);
      commands.push(cmd);
      const output = commands.length === 1 ? report : tapReply;
      return { ok: true, code: 0, stderr: "", stdout: output.replaceAll("\n", "\r\r\n") };
    },
  });
  return { touch, commands };
}

test("bounded observation validates a direct MT-B node, binary ABI and byte encoding", () => {
  const { touch, commands } = fixture();
  const axes = touch.inspect();
  assert.deepEqual(axes.x, { min: 0, max: 279 });
  assert.deepEqual(axes.y, { min: 0, max: 935 });
  assert.equal(commands.length, 1);
  const [cmd] = commands;
  assert.ok(cmd.includes(event));
  assert.match(cmd, /timeout 1 evtest/);
  assert.match(cmd, /\/proc\/\$\$\/exe/);
  assert.doesNotMatch(cmd, /exec 3|>&3|sendevent|\/dev\/input\/event\*/);
});

test("unknown ABI, truncated capabilities, wrong axes and a live contact all fail closed", () => {
  for (const [a, b] of [
    ["arch:aarch64", "arch:armv7l"],
    ["70 2 1", "70 1 1"],
    ["70 2 1", "70 2 2"],
    ["0 1 255", "0 1 5"],
    ["node:1234:d:43", "node:x;id"],
    ["(EV_SYN)", ""],
    ["BTN_TOUCH", "BTN_OTHER"],
    ["(INPUT_PROP_DIRECT)", ""],
    ["ABS_MT_SLOT", "ABS_OTHER"],
    ["Max      935", "Max      934"],
    ["Max      279", ""],
    ["code 53", "code 50"],
    ["Min        0", "Min        1"],
    ["observed", "busy"],
    ["observed", ""],
    ["observed", "Event: time 123.500, type 1 (EV_KEY)\nobserved"],
  ]) {
    const { touch, commands } = fixture(observation.replace(a, b));
    assert.throws(() => touch.calibrate(profile), Error, a);
    assert.equal(commands.length, 1);
    assert.throws(() => touch.tap(50, 50, { exclusive: true }));
    assert.equal(commands.length, 1);
  }
});

test("rejects coordinates outside either range and requires exclusive operation", () => {
  const { touch, commands } = fixture();
  touch.calibrate(profile);
  for (const [x, y] of [
    [0, 140],
    [936, 10],
    [20, 280],
    [1, -1],
    [1.1, 24],
    [NaN, 10],
    ["3", 8],
  ]) {
    assert.throws(() => touch.tap(x, y, { exclusive: true }), /range|coordinate/i);
  }
  assert.throws(() => touch.tap(10, 10), /exclusive/i);
  assert.equal(commands.length, 1);
});

function decode(octal) {
  const bytes = Buffer.from(
    Array.from(octal.matchAll(/\\0([0-7]{3})/g), (match) => parseInt(match[1], 8)),
  );
  assert.equal(bytes.length % 24, 0);
  const events = [];
  for (let i = 0; i < bytes.length; i += 24) {
    assert.deepEqual(bytes.subarray(i, i + 16), Buffer.alloc(16));
    events.push([
      bytes.readUInt16LE(i + 16),
      bytes.readUInt16LE(i + 18),
      bytes.readInt32LE(i + 20),
    ]);
  }
  return events;
}

test("one shell uses one fd with down, a 120ms hold, and exit-trapped up", () => {
  const { touch, commands } = fixture();
  const rawMatrix = [...profile.rawMatrix];
  touch.inspect();
  touch.calibrate({ ...profile, rawMatrix });
  rawMatrix[5] = 42;
  const result = touch.tap(1, 279, { exclusive: true });
  assert.deepEqual(result, { rawX: 279, rawY: 935, released: true });
  assert.equal(commands.length, 2);
  const cmd = commands[1];
  assert.ok(cmd.includes(event));
  assert.ok(cmd.includes("1234:d:43"));
  assert.match(cmd, /evtest --query .*EV_KEY BTN_TOUCH/);
  assert.match(
    cmd,
    /trap .*release.* 0\n[\s\S]*HUP INT TERM[\s\S]*>&3[\s\S]*usleep 120000[\s\S]*release\n/,
  );
  const frames = Array.from(cmd.matchAll(/printf '%b' '((?:\\0[0-7]{3})+)' >&3/g), (match) =>
    decode(match[1]),
  );
  assert.equal(frames.length, 2);
  assert.deepEqual(
    frames.find((frame) => frame.length === 8),
    [
      [3, 47, 0],
      [3, 57, 1],
      [3, 53, 279],
      [3, 54, 935],
      [3, 48, 1],
      [3, 58, 1],
      [1, 330, 1],
      [0, 0, 0],
    ],
  );
  assert.deepEqual(
    frames.find((frame) => frame.length === 6),
    [
      [3, 47, 0],
      [3, 48, 0],
      [3, 58, 0],
      [3, 57, -1],
      [1, 330, 0],
      [0, 0, 0],
    ],
  );
});

test("an uncertain release never gets retried and invalidates this handle", () => {
  for (const receipt of ["", "login with adb shell auth", "partial", "released\nnoise"]) {
    const { touch, commands } = fixture(observation, receipt);
    touch.calibrate(profile);
    assert.throws(() => touch.tap(100, 20, { exclusive: true }));
    assert.throws(() => touch.tap(100, 20, { exclusive: true }), /stopped|auth/i);
    assert.equal(commands.length, 2);
  }
});

test("one in-process writer per serial, fresh observations invalidate calibration", () => {
  const commands = [];
  const second = createStockTouch(target, {
    run() {
      throw Error("unexpected transport");
    },
  });
  const first = createStockTouch(target, {
    run([, cmd]) {
      commands.push(cmd);
      assert.throws(() => second.inspect(), /busy/i);
      return { ok: true, code: 0, stdout: observation, stderr: "" };
    },
  });
  first.calibrate(profile);
  first.inspect();
  assert.throws(() => first.tap(22, 20, { exclusive: true }), /calibrat/i);
  first.calibrate(profile);
  assert.throws(() => first.calibrate({ ...profile, width: 940 }), /calibrat/i);
  assert.throws(() => first.tap(22, 20, { exclusive: true }), /calibrat/i);
  assert.equal(commands.length, 2);
});

test("POSIX exit handler releases once after a failed hold or a TERM signal", (t) => {
  const { touch, commands } = fixture();
  touch.calibrate(profile);
  touch.tap(468, 140, { exclusive: true });
  // Run only the frame/cleanup block locally with fd 3 wired to stdout. No
  // device path, ADB, tool probe or actual input node is used in this test.
  const body = commands[1].slice(commands[1].indexOf("release() {"));
  assert.match(body, /^release\(\) \{/);
  assert.doesNotMatch(body, /\/dev\/|evtest|adb/);
  for (const [hold, status] of [
    ["return 0", 0],
    ["return 1", 4],
    ["kill -TERM $$", 6],
  ]) {
    const script = `exec 3>&1\nusleep() { ${hold}; }\n${body}`;
    const result = spawnSync("sh", ["-c", script], { timeout: 3000, windowsHide: true });
    if (result.error?.code === "ENOENT") return t.skip("optional POSIX shell not available");
    assert.ifError(result.error);
    assert.equal(result.status, status, result.stderr.toString());
    const out = result.stdout;
    assert.equal(out.length, 14 * 24 + (status === 0 ? "released\n".length : 0));
    assert.equal(out.readInt32LE(6 * 24 + 20), 1);
    assert.equal(out.readInt32LE(11 * 24 + 20), -1);
    assert.equal(out.readInt32LE(12 * 24 + 20), 0);
    assert.equal(out.subarray(14 * 24).toString(), status === 0 ? "released\n" : "");
  }
});
