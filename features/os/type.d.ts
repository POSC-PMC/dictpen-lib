declare module "dictpenlib_os" {
  export function get_nprocs(): number;
  export function arch(): string;
  export function available_parallelism(): number;
  export function uname_field(): string;
  export function memory_info(): string;
  export function uptime(): number;
  export function loadavg(): string;
  export function homedir(): string;
  export function tmpdir(): string;
  export function hostname(): string;
  export function constants_json(): string;
  export function get_priority(pid: number): number;
  export function set_priority(pid: number, priority: number): void;
  export function user_info(): {
    uid: number;
    gid: number;
    username: ArrayBuffer;
    homedir: ArrayBuffer;
    shell: ArrayBuffer;
  };
  export function network_interfaces(): Array<{
    name: string;
    address: string;
    netmask: string;
    family: "IPv4" | "IPv6";
    mac: string;
    internal: boolean;
    scopeid: number;
    maskBytes: ArrayBuffer;
  }>;
}
