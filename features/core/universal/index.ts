// @ts-nocheck
import { createCore } from "./core.js";
import { SDKError } from "./errors.js";
export { SDKError, ERROR_CODES } from "./errors.js";
export { createViewport, createPageScope } from "./core.js";
export { measureViewport } from "./measured-viewport.js";
export type { SurfaceLayout, MeasuredViewport } from "./measured-viewport.js";

export function createPenSDK(options = {}) {
  const core = createCore(options);
  const modules = Object.create(null);
  for (const key of Object.keys(options.modules || {})) {
    const domain = options.modules[key];
    if (
      ["media", "network", "data"].indexOf(key) < 0 ||
      !domain ||
      typeof domain.supports !== "function"
    ) {
      throw new SDKError("EINVAL", "Unknown or incomplete SDK domain");
    }
    modules[key] = domain;
  }
  return Object.assign({}, core, modules, {
    supports(name) {
      if (typeof name !== "string") return false;
      const dot = name.indexOf("."),
        domain = modules[name.slice(0, dot)];
      if (dot > 0 && domain) return domain.supports(name.slice(dot + 1)) === true;
      return core.supports(name);
    },
  });
}

export { createFalconSDK } from "./falcon.js";
export { createFalconApp } from "./falcon-app.js";
