import { SDKError, ERROR_CODES } from "../../core/universal/errors.js";

export interface FalconStorageOptions {
  callStyle?: "promise" | "callback";
  timeoutMs?: number;
}
export interface FalconStoragePort {
  getStorageKeys?: () => Promise<string[]>;
  getStorage?: (key: string) => Promise<string | null>;
  setStorage?: (key: string, value: string) => Promise<number>;
}
const bindings = new WeakMap<
  object,
  { style: string; timeout: number; port: Readonly<FalconStoragePort> }
>();
/** App-private object-parameter JSAPI only; never global storage or another fallback backend. */
export function createFalconStorage(
  api: Record<string, any>,
  options: FalconStorageOptions = {},
): Readonly<FalconStoragePort> {
  if (
    !api ||
    typeof api !== "object" ||
    Array.isArray(api) ||
    !options ||
    !["promise", "callback"].includes(options.callStyle ?? "promise") ||
    !Number.isInteger(options.timeoutMs ?? 2000) ||
    (options.timeoutMs ?? 2000) < 1 ||
    (options.timeoutMs ?? 2000) > 120000
  )
    throw new SDKError("EINVAL", "Invalid storage bridge");
  const style = options.callStyle ?? "promise",
    timeout = options.timeoutMs ?? 2000;
  const bound = bindings.get(api);
  if (bound) {
    if (bound.style !== style || bound.timeout !== timeout)
      throw new SDKError("EINVAL", "Reuse one binding configuration per storage backend");
    return bound.port;
  }
  const find = (name: string) =>
    typeof api[name] === "function"
      ? api[name].bind(api)
      : typeof api["storage." + name] === "function"
        ? api["storage." + name].bind(api)
        : null;
  const info = find("getStorageInfo"),
    get = find("getStorage"),
    set = find("setStorage");
  function error(value: any) {
    return new SDKError(
      typeof value?.code === "string" && ERROR_CODES.includes(value.code) ? value.code : "EIO",
      "Storage bridge failed",
    );
  }
  function invoke(method: Function, params: object): Promise<any> {
    return new Promise((resolve, reject) => {
      let done = false;
      const timer = setTimeout(
        () => settle(reject, new SDKError("ETIMEDOUT", "Storage bridge timed out")),
        timeout,
      );
      function settle(fn: (v: any) => void, value: any) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        fn(value);
      }
      try {
        if (style === "callback") {
          const returned = method(params, (result: any) => settle(resolve, result));
          // Some bridges return a rejecting Promise as well as using a callback.
          if (returned && typeof returned.then === "function")
            Promise.resolve(returned).catch((e) => settle(reject, error(e)));
        } else
          Promise.resolve(method(params)).then(
            (v) => settle(resolve, v),
            (e) => settle(reject, error(e)),
          );
      } catch (e) {
        settle(reject, error(e));
      }
    });
  }
  function reply(value: any) {
    if (
      !value ||
      typeof value !== "object" ||
      Array.isArray(value) ||
      value.success === false ||
      value.error ||
      (typeof value.code === "number" && value.code !== 0)
    )
      throw new SDKError("EIO", "Invalid storage reply");
    return value;
  }
  const port: FalconStoragePort = {};
  if (info)
    port.getStorageKeys = async () => {
      const keys = reply(await invoke(info, {})).keys;
      if (!Array.isArray(keys) || !keys.every((k) => typeof k === "string"))
        throw new SDKError("EIO", "Invalid storage keys");
      return keys.slice();
    };
  if (get)
    port.getStorage = async (key) => {
      if (typeof key !== "string" || !key || key.includes("\0"))
        throw new SDKError("EINVAL", "Invalid key");
      if (port.getStorageKeys && !(await port.getStorageKeys()).includes(key)) return null;
      const value = reply(await invoke(get, { key })).data;
      if (value !== null && typeof value !== "string")
        throw new SDKError("EIO", "Invalid storage value");
      return value;
    };
  if (set)
    port.setStorage = async (key, data) => {
      if (typeof key !== "string" || !key || key.includes("\0") || typeof data !== "string")
        throw new SDKError("EINVAL", "Invalid key/value");
      const result = await invoke(set, { key, data });
      if (result !== undefined && result !== 0) reply(result);
      return 0;
    };
  const frozen = Object.freeze(port);
  bindings.set(api, { style, timeout, port: frozen });
  return frozen;
}
