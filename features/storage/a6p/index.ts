// @ts-nocheck
export * from "../universal/index.js";
// A6 Pro uses the built-in Falcon object-parameter KV; no firmware module import.
export const targetId = "a6p";
export const protocol = "falcon-object";
export function bindStorage({ falcon } = {}) {
  if (!falcon || !falcon.jsapi || !falcon.jsapi.storage) {
    throw Object.assign(new Error("A6 Pro requires the built-in Falcon storage API"), {
      code: "ENOTSUP",
    });
  }
  return { falcon };
}
