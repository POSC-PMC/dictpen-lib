import test from "node:test";
import assert from "node:assert/strict";
import { createPenSDK } from "../dist/features/core/universal/index.js";

test("opt-in domains do not override core capabilities or claim unknown methods", () => {
  const data = { supports: (name) => name === "readFile" };
  const sdk = createPenSDK({ modules: { data } });
  assert.equal(sdk.data, data);
  assert.equal(sdk.supports("data.readFile"), true);
  for (const name of ["data.deleteDevice", "data.", "x.toString", "__proto__.supports", null])
    assert.equal(sdk.supports(name), false);
  assert.equal(sdk.supports("page.scope"), true);
  assert.throws(() => createPenSDK({ modules: { native: data } }), { code: "EINVAL" });
});
