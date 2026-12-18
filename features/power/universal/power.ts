// @ts-nocheck
import { SDKError } from "../../core/universal/errors.js";

// Importing this adapter never loads an ELF or touches sysfs. Inject only an
// app-local module explicitly included by the caller's target build.
export function createPower(nativeModule) {
  return Object.freeze({
    readPercent() {
      if (arguments.length !== 0) throw new SDKError("EINVAL");
      if (!nativeModule || typeof nativeModule.readPercent !== "function")
        throw new SDKError("ENOTSUP");
      let value;
      try {
        value = nativeModule.readPercent();
      } catch (e) {
        throw new SDKError(e && e.code === "EINTEGRITY" ? "EINTEGRITY" : "ENOTSUP");
      }
      if (!Number.isInteger(value) || value < 0 || value > 100) throw new SDKError("EINTEGRITY");
      return value;
    },
  });
}
