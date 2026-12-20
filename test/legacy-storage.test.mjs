import test from "node:test";
import assert from "node:assert/strict";
import * as storageAPI from "../dist/features/storage/index.js";
import { createFalconSDK } from "../dist/features/core/index.js";
const create = (...args) => {
  assert.equal(typeof storageAPI.createFalconStorage, "function");
  return storageAPI.createFalconStorage(...args);
};

test("callback JSAPI works with private data and core KV, without loading native", async () => {
  const values = new Map(),
    calls = [];
  const bridge = {
    getStorageInfo(q, cb) {
      calls.push("keys");
      setTimeout(() => cb({ keys: [...values.keys()] }), 0);
    },
    getStorage(q, cb) {
      assert.equal(this, bridge);
      setTimeout(() => cb({ data: values.get(q.key) }), 0);
    },
    setStorage(q, cb) {
      values.set(q.key, q.data);
      setTimeout(() => cb({ success: true }), 0);
    },
  };
  const sdk = createFalconSDK({
    storageBridge: { api: bridge, callStyle: "callback", timeoutMs: 1000 },
  });
  assert.deepEqual(calls, []);
  assert.equal(sdk.supports("kv.flush"), true);
  assert.equal(await sdk.kv.readOptional("absent"), null);
  sdk.kv.stage("setting", "中文");
  await sdk.kv.flush();
  assert.equal(await sdk.kv.read("setting"), "中文");
  await sdk.data.writeFile("file", "内容");
  assert.equal(await sdk.data.readFile("file", "utf8"), "内容");
});

test("one bridge identity shares private-volume locks and rejects conflicting binding settings", async () => {
  const values = new Map();
  const bridge = {
    getStorageInfo: () => ({ keys: [...values.keys()] }),
    getStorage: ({ key }) => ({ data: values.get(key) }),
    setStorage: ({ key, data }) => {
      values.set(key, data);
    },
  };
  assert.equal(create(bridge), create(bridge));
  assert.throws(() => create(bridge, { callStyle: "callback" }), { code: "EINVAL" });
  const a = createFalconSDK({ storageBridge: { api: bridge } }),
    b = createFalconSDK({ storageBridge: { api: bridge } });
  await Promise.all([a.data.writeFile("a", "A"), b.data.writeFile("b", "B")]);
  assert.equal(await a.data.readFile("b", "utf8"), "B");
  assert.equal(await b.data.readFile("a", "utf8"), "A");
});

test("timeouts and late callbacks never switch storage backend or report empty success", async () => {
  let reply,
    count = 0;
  const adapter = create(
    {
      getStorage(q, cb) {
        count++;
        reply = cb;
      },
    },
    { callStyle: "callback", timeoutMs: 5 },
  );
  await assert.rejects(adapter.getStorage("key"), { code: "ETIMEDOUT" });
  reply({ data: "late" });
  assert.equal(count, 1);
  await assert.rejects(
    create({
      getStorage() {
        throw Error("private");
      },
    }).getStorage("x"),
    { code: "EIO" },
  );
});

test("explicit flat bridge names retain receiver and reject malformed replies", async () => {
  const flat = {
    "storage.getStorageInfo"(q, cb) {
      assert.equal(this, flat);
      cb({ keys: ["x"] });
    },
    "storage.getStorage"(q, cb) {
      cb({ data: "value" });
    },
  };
  const a = create(flat, { callStyle: "callback" });
  assert.deepEqual(await a.getStorageKeys(), ["x"]);
  assert.equal(await a.getStorage("x"), "value");
  await assert.rejects(create({ getStorage: () => ({ error: 1, data: "bad" }) }).getStorage("x"), {
    code: "EIO",
  });
  await assert.rejects(create({ getStorageInfo: () => ({ keys: [1] }) }).getStorageKeys(), {
    code: "EIO",
  });
});
