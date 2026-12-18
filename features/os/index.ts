import {
  available_parallelism,
  arch,
  uname_field,
  memory_info,
  uptime,
  loadavg as nativeLoadavg,
  homedir,
  tmpdir as nativeTmpdir,
  hostname,
  constants_json,
  get_priority,
  set_priority,
  user_info,
  network_interfaces,
} from "dictpenlib_os";

export const EOL = "\n";
export const devNull = "/dev/null";
export type NetworkInterfaceInfo = {
  address: string;
  netmask: string;
  mac: string;
  internal: boolean;
  cidr: string | null;
} & ({ family: "IPv4" } | { family: "IPv6"; scopeid: number });

export function networkInterfaces(): Record<string, NetworkInterfaceInfo[]> {
  const result: Record<string, NetworkInterfaceInfo[]> = Object.create(null);
  for (const item of network_interfaces()) {
    let prefix = 0;
    let zeroSeen = false;
    let valid = true;
    for (const byte of new Uint8Array(item.maskBytes)) {
      for (let bit = 7; bit >= 0; bit--) {
        if (byte & (1 << bit)) {
          if (zeroSeen) valid = false;
          prefix++;
        } else zeroSeen = true;
      }
    }
    const common = {
      address: item.address,
      netmask: item.netmask,
      mac: item.mac,
      internal: item.internal,
      cidr: valid ? `${item.address}/${prefix}` : null,
    };
    const entry: NetworkInterfaceInfo =
      item.family === "IPv6"
        ? { ...common, family: "IPv6", scopeid: item.scopeid }
        : { ...common, family: "IPv4" };
    if (!result[item.name]) result[item.name] = [];
    result[item.name]!.push(entry);
  }
  return result;
}
export interface UserInfo<T extends string | Buffer> {
  username: T;
  uid: number;
  gid: number;
  shell: T;
  homedir: T;
}
export function userInfo(options: { encoding: "buffer" }): UserInfo<Buffer>;
export function userInfo(options?: { encoding?: BufferEncoding }): UserInfo<string>;
export function userInfo(options?: {
  encoding?: BufferEncoding | "buffer";
}): UserInfo<string> | UserInfo<Buffer> {
  if (options !== undefined && (options === null || typeof options !== "object"))
    throw new TypeError("options must be an object");
  const encoding = options?.encoding ?? "utf8";
  if (typeof encoding !== "string") throw new TypeError("encoding must be a string");
  const BufferClass = globalThis.Buffer;
  if (encoding !== "buffer" && BufferClass && !BufferClass.isEncoding(encoding))
    throw new TypeError(`Unknown encoding: ${encoding}`);
  if (!BufferClass && encoding !== "utf8" && encoding !== "utf-8")
    throw new Error(`Encoding ${encoding} requires Buffer support`);
  const info = user_info();
  function convert(value: ArrayBuffer): string | Buffer {
    if (BufferClass) {
      const bytes = BufferClass.from(value);
      return encoding === "buffer" ? bytes : bytes.toString(encoding as BufferEncoding);
    }
    const encoded = Array.from(
      new Uint8Array(value),
      (byte) => "%" + byte.toString(16).padStart(2, "0"),
    ).join("");
    return decodeURIComponent(encoded);
  }
  const username = convert(info.username);
  const shell = convert(info.shell);
  const home = convert(info.homedir);
  if (typeof username === "string" && typeof shell === "string" && typeof home === "string")
    return { username, uid: info.uid, gid: info.gid, shell, homedir: home };
  if (typeof username !== "string" && typeof shell !== "string" && typeof home !== "string")
    return { username, uid: info.uid, gid: info.gid, shell, homedir: home };
  throw new Error("Inconsistent user information encoding");
}
function validateInteger(value: number, name: string, min: number, max: number): void {
  if (typeof value !== "number") throw new TypeError(`${name} must be a number`);
  if (!Number.isInteger(value) || value < min || value > max)
    throw new RangeError(`${name} must be an integer between ${min} and ${max}`);
}
export function getPriority(pid = 0): number {
  validateInteger(pid, "pid", -2147483648, 2147483647);
  return get_priority(pid);
}
export function setPriority(priority: number): void;
export function setPriority(pid: number, priority: number): void;
export function setPriority(pidOrPriority: number, priority?: number): void {
  const pid = priority === undefined ? 0 : pidOrPriority;
  const value = priority === undefined ? pidOrPriority : priority;
  validateInteger(pid, "pid", -2147483648, 2147483647);
  validateInteger(value, "priority", -20, 19);
  set_priority(pid, value);
}
const nativeConstants: {
  errno: Record<string, number>;
  signals: Record<string, number>;
  dlopen: Record<string, number>;
} = JSON.parse(constants_json());
export const constants = {
  UV_UDP_REUSEADDR: 4,
  ...nativeConstants,
  priority: {
    PRIORITY_LOW: 19,
    PRIORITY_BELOW_NORMAL: 10,
    PRIORITY_NORMAL: 0,
    PRIORITY_ABOVE_NORMAL: -7,
    PRIORITY_HIGH: -14,
    PRIORITY_HIGHEST: -20,
  },
};
export function availableParallelism() {
  return available_parallelism();
}
export { arch, homedir, hostname, uptime };
export const platform = () => "linux";
export const endianness = () => {
  const bytes = new Uint8Array(new Uint16Array([1]).buffer);
  return bytes[0] === 1 ? "LE" : "BE";
};
function uname(index: number): string {
  const value = uname_field().split("\n")[index];
  if (value === undefined) throw new Error("Invalid uname response");
  return value;
}
export const type = () => uname(0);
export const release = () => uname(1);
export const version = () => uname(2);
export const machine = () => uname(3);
function memory(index: number): number {
  const value = memory_info().split("\n")[index];
  if (value === undefined || !Number.isFinite(Number(value)))
    throw new Error("Invalid memory response");
  return Number(value);
}
export const totalmem = () => memory(0);
export const freemem = () => memory(1);
export function loadavg(): number[] {
  const values = nativeLoadavg().split("\n").map(Number);
  if (values.length !== 3 || values.some((value) => !Number.isFinite(value)))
    throw new Error("Invalid load average response");
  return values;
}
export function tmpdir(): string {
  const value = nativeTmpdir();
  return value.length > 1 && value.endsWith("/") ? value.slice(0, -1) : value;
}
