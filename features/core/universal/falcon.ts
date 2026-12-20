// @ts-nocheck
import { createPenSDK } from "./index.js";
import { SDKError } from "./errors.js";
import { createData } from "../../storage/universal/data.js";
import { createFalconStorage } from "../../storage/universal/falcon-storage.js";
import { createNetwork, createFalconTransport } from "../../http/universal/network.js";
import { createMedia } from "../../media/universal/media.js";

const storageAdapters = new WeakMap();
function bindStorage(storage) {
  if (
    !storage ||
    typeof storage.getStorageInfo !== "function" ||
    typeof storage.getStorage !== "function"
  )
    return undefined;
  if (storageAdapters.has(storage)) return storageAdapters.get(storage);
  const adapter = {
    async getStorageKeys() {
      const result = await storage.getStorageInfo({});
      return result && result.keys;
    },
    async getStorage(key) {
      const result = await storage.getStorage({ key });
      return result && result.data;
    },
  };
  if (typeof storage.setStorage === "function")
    adapter.setStorage = async (key, data) => {
      const result = await storage.setStorage({ key, data });
      if (
        result === false ||
        (typeof result === "number" && result !== 0) ||
        (result && (result.success === false || result.error))
      )
        throw new SDKError("EIO", "KV write rejected");
      return 0;
    };
  storageAdapters.set(storage, adapter);
  return adapter;
}

/** Convenience assembly. Import individual domains instead when bundle size matters. */
export function createFalconSDK(options = {}) {
  const {
    falcon,
    native,
    data = {},
    network = {},
    media = {},
    redirectsDisabled = false,
    storageBridge,
  } = options;
  const api = (falcon && falcon.jsapi) || {};
  const legacy = storageBridge
    ? createFalconStorage(storageBridge.api, {
        callStyle: storageBridge.callStyle,
        timeoutMs: storageBridge.timeoutMs,
      })
    : undefined;
  const dataHost = Object.assign({ storage: legacy ?? bindStorage(api.storage) }, data.host);
  const netOptions = Object.assign({}, network);
  if (!netOptions.transport && redirectsDisabled && api.http)
    netOptions.transport = createFalconTransport(api.http, { redirectsDisabled: true });
  const modules = {
    data: createData(Object.assign({}, data, { host: dataHost })),
    media: createMedia(Object.assign({ falcon }, media)),
    network: createNetwork(netOptions),
  };
  const coreOptions = { falcon, native, modules };
  if (legacy) coreOptions.storageModule = legacy;
  if (Object.prototype.hasOwnProperty.call(options, "storageModule"))
    coreOptions.storageModule = options.storageModule;
  return createPenSDK(coreOptions);
}
