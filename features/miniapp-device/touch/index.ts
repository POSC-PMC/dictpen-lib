// SPDX-License-Identifier: MIT
// PC only. Keep one external owner per serial across processes, human input and
// screenshots. Verify the foreground before each tap and its effect afterwards.
import { stockSession, type MiniappDeviceOptions } from "../transport.js";

const nodeStat = "stat -L -c '%i:%t:%T'";
const idle = 'timeout 1 evtest --query "$e" EV_KEY BTN_TOUCH >/dev/null || exit 3';
const guard = '[ -c "$e" ] && [ ! -L "$e" ] && [ -r "$e" ] || exit 2';
const busy = new Set<string>();
export interface TouchCalibration {
  width: number;
  height: number;
  rawMatrix: readonly number[];
  sameDevice: true;
}
type Observation = ReturnType<typeof parseProbe>;
type Point = { rawX: number; rawY: number };

function probe(event: string) {
  return [
    `e=${event}`,
    guard,
    'for c in uname od stat timeout evtest usleep; do command -v "$c" >/dev/null || exit 2; done',
    "usleep 1 || exit 2",
    'printf "arch:"; uname -m || exit 2',
    'printf "elf:"; od -An -tu1 -N6 /proc/$$/exe || exit 2',
    "printf 'bytes:'; printf '%b' '\\0000\\0001\\0377' | od -An -tu1 || exit 2",
    `printf 'node:'; ${nodeStat} "$e" || exit 2`,
    'timeout 1 evtest "$e"; case $? in 0|124|143) ;; *) exit 2;; esac',
    idle,
    "printf '\\nobserved\\n'",
  ].join("\n");
}

function parseProbe(report: string) {
  const header =
    /^arch:aarch64\nelf:[ \t]*127\s+69\s+76\s+70\s+2\s+1[ \t]*\nbytes:[ \t]*0\s+1\s+255[ \t]*\nnode:(\d+:d:[0-9a-f]+)\n/.exec(
      report,
    );
  if (!header || !report.endsWith("\nobserved"))
    throw Error("Unsupported touch ABI or incomplete observation");
  const lines = report
    .slice(header[0].length)
    .split("\n")
    .map((line) => line.trim());
  if (lines.some((line) => line.startsWith("Event:")))
    throw Error("Touch activity during observation");
  for (const required of [
    "Event type 0 (EV_SYN)",
    "Event type 1 (EV_KEY)",
    "Event code 330 (BTN_TOUCH)",
    "Event type 3 (EV_ABS)",
    "Property type 1 (INPUT_PROP_DIRECT)",
  ]) {
    if (!lines.includes(required)) throw Error("Expected a direct multitouch device");
  }
  function axis(code: number, name: string) {
    const marker = `Event code ${code} (ABS_MT_${name})`;
    const i = lines.indexOf(marker);
    if (i < 0 || i !== lines.lastIndexOf(marker)) throw Error("Missing or ambiguous touch axis");
    const min = /^Min\s+(\d+)$/.exec(lines[i + 2] ?? "")?.[1];
    const max = /^Max\s+(\d+)$/.exec(lines[i + 3] ?? "")?.[1];
    if (
      !/^Value\s+-?\d+$/.test(lines[i + 1] ?? "") ||
      !(Number(min) === 0 && Number(max) >= 1 && Number(max) <= 65535)
    ) {
      throw Error("Unsupported touch axis range");
    }
    return Object.freeze({ min: Number(min), max: Number(max) });
  }
  const axes = Object.freeze({
    slot: axis(47, "SLOT"),
    major: axis(48, "TOUCH_MAJOR"),
    x: axis(53, "POSITION_X"),
    y: axis(54, "POSITION_Y"),
    tracking: axis(57, "TRACKING_ID"),
    pressure: axis(58, "PRESSURE"),
  });
  return { axes, node: header[1]! };
}

// A signed permutation only. A measured reversed axis may use extent rather
// than extent - 1; reject its out-of-range edge at tap time, never clamp it.
function mapping({ width, height, rawMatrix, sameDevice }: TouchCalibration) {
  if (sameDevice !== true) throw Error("Same-device calibration evidence required");
  if (![width, height].every((n) => Number.isInteger(n) && n > 1 && n <= 65536))
    throw Error("Invalid calibration dimensions");
  if (
    !Array.isArray(rawMatrix) ||
    rawMatrix.length !== 6 ||
    !Array.from(rawMatrix).every(Number.isSafeInteger)
  ) {
    throw Error("Invalid calibration mapping");
  }
  const [a, b, c, d, e, f] = rawMatrix as [number, number, number, number, number, number];
  if (
    Math.abs(a) + Math.abs(b) !== 1 ||
    Math.abs(d) + Math.abs(e) !== 1 ||
    Math.abs(a * e - b * d) !== 1
  ) {
    throw Error("Expected an orthogonal mapping");
  }
  return (axes: Observation["axes"]) => {
    function check(axis: { max: number }, length: number, sign: number, origin: number) {
      if (
        axis.max + 1 !== length ||
        (sign > 0 ? origin !== 0 : origin !== axis.max && origin !== length)
      ) {
        throw Error("Calibration does not match measured axes");
      }
    }
    check(axes.x, a ? width : height, a + b, c);
    check(axes.y, d ? width : height, d + e, f);
    return (x: number, y: number) => {
      if (
        !Number.isInteger(x) ||
        !Number.isInteger(y) ||
        x < 0 ||
        x >= width ||
        y < 0 ||
        y >= height
      ) {
        throw Error("Invalid screen coordinates");
      }
      const rawX = a * x + b * y + c,
        rawY = d * x + e * y + f;
      if (rawX < 0 || rawX > axes.x.max || rawY < 0 || rawY > axes.y.max)
        throw Error("Outside measured axis range");
      return { rawX, rawY };
    };
  };
}

// Only for the probed aarch64 ELF64 LE shell. timeval stays zero. Each whole
// frame fits into one printf; octal avoids NULs on the host/ADB command line.
function frame(events: [number, number, number][]) {
  const bytes = Buffer.alloc(events.length * 24);
  events.forEach(([type, code, value], i) => {
    bytes.writeUInt16LE(type, 24 * i + 16);
    bytes.writeUInt16LE(code, 24 * i + 18);
    bytes.writeInt32LE(value, 24 * i + 20);
  });
  const octal = Array.from(bytes, (b) => "\\0" + b.toString(8).padStart(3, "0")).join("");
  return `printf '%b' '${octal}' >&3 || exit 5`;
}

function tapScript(event: string, node: string, { rawX, rawY }: Point) {
  // On the tested Falcon host, BTN_TOUCH first reached evtest without changing
  // the selected tab. Publish contact state before the button edge in each frame.
  const down = frame([
    [3, 47, 0],
    [3, 57, 1],
    [3, 53, rawX],
    [3, 54, rawY],
    [3, 48, 1],
    [3, 58, 1],
    [1, 330, 1],
    [0, 0, 0],
  ]);
  const up = frame([
    [3, 47, 0],
    [3, 48, 0],
    [3, 58, 0],
    [3, 57, -1],
    [1, 330, 0],
    [0, 0, 0],
  ]);
  // Release in the remote shell, not a second ADB transaction. A lost receipt
  // or a hard kill is an unknown outcome; never replay or auto-retry the input.
  return [
    `e=${event}`,
    guard,
    '[ -w "$e" ] || exit 2',
    'exec 3<>"$e" || exit 2',
    `[ "$(${nodeStat} /proc/$$/fd/3)" = '${node}' ] || exit 2`,
    idle,
    "release() {",
    '  trap "" HUP INT TERM',
    "  trap - 0",
    `  ${up}`,
    "  exec 3>&-",
    "}",
    "trap 'release' 0",
    "trap 'exit 6' HUP INT TERM",
    down,
    "usleep 120000 || exit 4",
    "release",
    "echo released",
  ].join("\n");
}

/** Explicit serial and /dev/input/eventN only. inspect() is read-only and
 * invalidates prior calibration. calibrate({width,height,rawMatrix,sameDevice:true})
 * requires an independently measured orientation/offset on this firmware; axis
 * ranges alone cannot establish them. tap(x,y,{exclusive:true}) confirms frame
 * dispatch, not a UI transition. Discard this handle on error or reconnection.
 */
export function createStockTouch(
  { serial, event }: { serial: string; event: string },
  options: MiniappDeviceOptions = {},
) {
  const session = stockSession(serial, options);
  if (typeof event !== "string" || !/^\/dev\/input\/event(?:0|[1-9]\d{0,3})$/.test(event))
    throw Error("Invalid event path");
  let observed: Observation | undefined,
    convert: ((x: number, y: number) => Point) | undefined,
    stopped = false;
  function ready() {
    if (stopped) throw Error("Touch handle stopped; verify device state");
    if (busy.has(serial)) throw Error("Device busy");
  }
  function execute<T>(script: string, parse: (text: string) => T) {
    ready();
    busy.add(serial);
    try {
      const text = session.shell(script);
      if (Buffer.byteLength(text) > 65536) throw Error("Invalid touch response");
      return parse(text);
    } catch (failure) {
      stopped = true;
      throw failure;
    } finally {
      busy.delete(serial);
    }
  }
  function inspect() {
    ready();
    convert = undefined;
    observed = execute(probe(event), parseProbe);
    return observed.axes;
  }
  function calibrate(profile: TouchCalibration) {
    ready();
    convert = undefined;
    const validate = mapping(profile);
    const axes = observed?.axes ?? inspect();
    convert = validate(axes);
    return axes;
  }
  function tap(x: number, y: number, options: { exclusive: true }) {
    ready();
    if (!convert || !observed) throw Error("Touch calibration required");
    if (options?.exclusive !== true) throw Error("Exclusive access required");
    const raw = convert(x, y);
    return execute(tapScript(event, observed.node, raw), (text) => {
      if (text !== "released") throw Error("Unknown release outcome; verify device state");
      return { ...raw, released: true as const };
    });
  }
  return Object.freeze({ inspect, calibrate, tap });
}
