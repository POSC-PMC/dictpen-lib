import test from "node:test";
import assert from "node:assert/strict";
import { createFalconSDK } from "../dist/features/core/universal/falcon.js";

test("mounts optional domains without importing device modules or touching storage at startup", async () => {
  const entries = new Map(),
    writes = [];
  const storage = {
    async getStorageInfo() {
      return { keys: [...entries.keys()] };
    },
    async getStorage({ key }) {
      return { data: entries.get(key) };
    },
    async setStorage({ key, data }) {
      writes.push(key);
      entries.set(key, data);
    },
  };
  const sdk = createFalconSDK({ falcon: { jsapi: { storage } } });
  assert.equal(sdk.supports("media.camera.capture"), false);
  assert.equal(sdk.supports("data.writeFile"), true);
  assert.equal(sdk.supports("data.diskCapacity"), false);
  assert.deepEqual(writes, []);
  await sdk.data.writeFile("welcome", "hi");
  assert.equal(await sdk.data.readFile("welcome", "utf8"), "hi");
  assert.equal(writes.length, 1);
  const unknown = createFalconSDK();
  assert.equal(unknown.supports("data.readFile"), false);
});

test("storageModule selects core KV only; the composed private volume keeps its own backend", async () => {
  const calls = [],
    entries = new Map();
  const storage = {
    getStorageInfo() {
      calls.push("keys");
      return { keys: [...entries.keys()] };
    },
    getStorage({ key }) {
      calls.push("volume read");
      return { data: entries.get(key) };
    },
    setStorage({ key, data }) {
      calls.push("volume write");
      entries.set(key, data);
    },
  };
  const sdk = createFalconSDK({
    falcon: { jsapi: { storage } },
    storageModule: {
      getStorage(key) {
        calls.push(key);
        return null;
      },
    },
  });
  assert.equal(sdk.supports("data.writeFile"), true);
  assert.equal(sdk.supports("kv.readOptional"), true);
  assert.equal(sdk.supports("kv.flush"), false);
  sdk.kv.stage("test", "only in memory");
  assert.deepEqual(calls, []);
  assert.equal(await sdk.kv.readOptional("test"), null);
  await assert.rejects(sdk.kv.flush(), { code: "ENOTSUP" });
  assert.deepEqual(calls, ["test"]);
  await sdk.data.writeFile("file", "content");
  assert.equal(await sdk.data.readFile("file", "utf8"), "content");
  assert.deepEqual(calls, ["test", "keys", "volume write", "keys", "volume read"]);
});

test("composed entry reads only its declared options and never switches protocols after host failure", async () => {
  const fallback = [],
    calls = [];
  const options = {
    falcon: {
      jsapi: {
        storage: {
          getStorage(q) {
            fallback.push(q);
            return { data: "wrong" };
          },
          setStorage(q) {
            fallback.push(q);
          },
        },
      },
    },
    get unrelated() {
      throw Error("must not evaluate other application options");
    },
  };
  Object.defineProperty(options, "storageModule", {
    value: {
      getStorage(key) {
        calls.push(["get", key]);
        throw Error();
      },
      setStorage(key, data) {
        calls.push(["set", key, data]);
        return false;
      },
    },
  });
  const sdk = createFalconSDK(options);
  await assert.rejects(sdk.kv.readOptional("k"), { code: "EIO" });
  sdk.kv.stage("k", "pending");
  await assert.rejects(sdk.kv.flush(), { code: "EIO" });
  assert.equal(sdk.kv.peek("k"), "pending");
  assert.deepEqual(fallback, []);
  assert.deepEqual(calls, [
    ["get", "k"],
    ["set", "k", "pending"],
  ]);
});

test("composed entry preserves the default Falcon KV protocol when no module option is present", async () => {
  const calls = [];
  const storage = {
    getStorage(q) {
      calls.push(q);
      return { data: null };
    },
    setStorage(q) {
      calls.push(q);
    },
  };
  const sdk = createFalconSDK({ falcon: { jsapi: { storage } } });
  assert.equal(await sdk.kv.readOptional("font"), null);
  sdk.kv.stage("font", "small");
  assert.equal(await sdk.kv.flush(), 1);
  assert.deepEqual(calls, [{ key: "font" }, { key: "font", data: "small" }]);
});
