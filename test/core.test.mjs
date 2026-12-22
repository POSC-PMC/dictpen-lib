import test from "node:test";
import assert from "node:assert/strict";
import {
  createCore,
  createViewport,
  createPageScope,
} from "../dist/features/core/universal/core.js";
import { createPenSDK } from "../dist/features/core/universal/index.js";

const code = (code) => (error) => error.code === code;

test("unconfigured host: no fabricated profile or native fallback", () => {
  const sdk = createCore();
  assert.equal(sdk.device.info().model, null);
  assert.equal(sdk.supports("native.challenge"), false);
  assert.throws(() => sdk.native.challenge(4), code("ENOTSUP"));
  assert.throws(() => sdk.native.challenge(-1), code("EINVAL"));
  assert.equal(sdk.supports("constructor"), false);
});

test("logical size uses complete explicitly injected host pairs without rotating or measuring metadata", () => {
  const falcon = { env: { deviceWidth: "560", deviceHeight: 170, width: 999, height: 999 } };
  const legacy = { env: { width: 800, height: 254 } };
  const sdk = createPenSDK({ falcon, legacy });
  assert.equal(sdk.supports("device.logicalSize"), true);
  assert.deepEqual(sdk.device.logicalSize(), { width: 560, height: 170, source: "falcon.env" });
  falcon.env.deviceWidth = 360; falcon.env.deviceHeight = 640;
  assert.deepEqual(sdk.device.logicalSize(), { width: 360, height: 640, source: "falcon.env" });
  assert.deepEqual(sdk.device.info(), { model: null, falcon: null, api: null, width: 360, height: 640 });
  assert.deepEqual(createCore({ legacy }).device.logicalSize(), { width: 800, height: 254, source: "fs.env" });
});

test("logical size isolates throwing and invalid metrics, never combines dimensions from different pairs", () => {
  const legacy = { env: { width: 800, height: 254 } };
  const falcon = { env: { get deviceWidth() { throw Error("private"); }, deviceHeight: 480, width: 560, height: 170 } };
  assert.deepEqual(createCore({ falcon, legacy }).device.logicalSize(), { width: 560, height: 170, source: "falcon.env" });
  for (const env of [{ deviceWidth: true, deviceHeight: 480 }, { deviceWidth: 1000, height: 500 }, { deviceWidth: Infinity, deviceHeight: 500 }, { deviceWidth: 500, deviceHeight: -1 }, { deviceWidth: 32769, deviceHeight: 500 }]) {
    assert.deepEqual(createCore({ falcon: { env }, legacy }).device.logicalSize(), { width: 800, height: 254, source: "fs.env" });
  }
  const throwing = { get env() { throw Error("private host data"); } };
  assert.deepEqual(createCore({ falcon: throwing, legacy }).device.logicalSize(), { width: 800, height: 254, source: "fs.env" });
});

test("missing logical size is diagnostic ENOTSUP and never borrows a model or global profile", () => {
  const previous = globalThis.$falcon;
  globalThis.$falcon = { env: { deviceWidth: 936, deviceHeight: 280 } };
  try {
    for (const sdk of [createCore(), createPenSDK({ falcon: { env: { deviceWidth: 560 } } }), createCore({ falcon: { get env() { throw Error("private"); } } })]) {
      assert.equal(sdk.supports("device.logicalSize"), false);
      assert.throws(() => sdk.device.logicalSize(), error => error.code === "ENOTSUP" && /logical viewport/i.test(error.message) && !/private/.test(error.message));
    }
  } finally {
    if (previous === undefined) delete globalThis.$falcon;
    else globalThis.$falcon = previous;
  }
});

test("native result must be a uint32, host failures do not leak details", () => {
  assert.equal(
    createCore({ native: { challenge: () => 4294967295 } }).native.challenge(1),
    4294967295,
  );
  assert.throws(
    () => createCore({ native: { challenge: () => null } }).native.challenge(0),
    code("EIO"),
  );
  assert.throws(
    () =>
      createCore({
        native: {
          challenge: () => {
            throw Error("private");
          },
        },
      }).native.challenge(0),
    (e) => e.code === "EIO" && !e.message.includes("private"),
  );
});

test("viewport letterboxes without distortion, rejects margins and supports calibrated raw mapping", () => {
  const v = createViewport({ width: 936, height: 280, designWidth: 400, designHeight: 200 });
  assert.deepEqual(v.toScreen(200, 100), { x: 468, y: 140 });
  assert.deepEqual(v.fromScreen(468, 140), { x: 200, y: 100 });
  assert.equal(v.fromScreen(0, 0), null);
  assert.throws(() => v.toRaw(468, 140), code("ENOTSUP"));
  const pen = createViewport({
    width: 936,
    height: 280,
    designWidth: 936,
    designHeight: 280,
    rawMatrix: [0, 1, 0, -1, 0, 936],
  });
  assert.deepEqual(pen.toRaw(14, 20), { x: 20, y: 922 });
  assert.throws(() => pen.toRaw(936, 280), code("EINVAL"));
  const vertical = createViewport({ width: 280, height: 936, designWidth: 280, designHeight: 936 });
  assert.equal(vertical.orientation, "portrait");
});

test("page resource cleanup is idempotent, LIFO, and ignores obsolete callbacks", () => {
  const page = createPageScope(),
    calls = [];
  page.on("show", () => calls.push("shown"));
  page.emit("show");
  page.emit("show");
  page.on("unload", () => calls.push("unloaded"));
  page.own(() => calls.push("a"));
  page.own(() => {
    calls.push("b");
    throw Error();
  });
  const late = page.guard(() => calls.push("late"));
  page.dispose();
  page.dispose();
  late();
  page.emit("show");
  assert.deepEqual(calls, ["shown", "unloaded", "b", "a"]);
  assert.throws(() => page.own(() => {}), code("ECLOSED"));
});

test("hot paths, including diagnostics, never invoke storage; only flush persists", async () => {
  const writes = [];
  let reads = 0;
  const sdk = createCore({
    falcon: {
      jsapi: {
        storage: {
          getStorage() {
            reads++;
            return { data: "old" };
          },
          setStorage(v) {
            writes.push(v);
          },
        },
      },
    },
  });
  for (let i = 0; i < 1000; i++) {
    sdk.kv.stage("demo", String(i));
    sdk.diagnostics.record("EIO");
    sdk.device.info();
  }
  assert.equal(sdk.kv.peek("demo"), "999");
  assert.equal(reads, 0);
  assert.deepEqual(writes, []);
  assert.equal(sdk.diagnostics.snapshot().length, 32);
  assert.throws(() => sdk.diagnostics.record("secret_token"), code("EINVAL"));
  assert.equal(await sdk.kv.flush(), 1);
  assert.deepEqual(writes, [{ key: "demo", data: "999" }]);
  assert.equal(await sdk.kv.read("demo"), "old");
  assert.equal(reads, 1);
});

test("KV cannot overwrite the private volume, or acknowledge explicit backend failure", async () => {
  const sdk = createCore({
    falcon: { jsapi: { storage: { setStorage: () => ({ success: false }) } } },
  });
  assert.throws(() => sdk.kv.stage("pen_sdk_private_volume_v1", "bad"), code("EINVAL"));
  sdk.kv.stage("font", "large");
  await assert.rejects(sdk.kv.flush(), code("EIO"));
  assert.equal(sdk.kv.peek("font"), "large");
});

test("a newer staged value survives in-flight flush; failures remain retryable", async () => {
  let release,
    fail = true;
  const values = [];
  const sdk = createCore({
    falcon: {
      jsapi: {
        storage: {
          setStorage({ data }) {
            values.push(data);
            if (fail) return Promise.reject(Error());
            return new Promise((r) => {
              release = r;
            });
          },
        },
      },
    },
  });
  sdk.kv.stage("key", "first");
  await assert.rejects(sdk.kv.flush(), code("EIO"));
  fail = false;
  const pending = sdk.kv.flush();
  sdk.kv.stage("key", "next");
  await assert.rejects(sdk.kv.flush(), code("EBUSY"));
  release();
  assert.equal(await pending, 1);
  assert.equal(sdk.kv.peek("key"), "next");
  const second = sdk.kv.flush();
  release();
  await second;
  assert.deepEqual(values, ["first", "first", "next"]);
});

test("public entry selects positional KV without performing I/O or overriding other domains", async () => {
  const calls = [],
    entries = new Map([["font", "old"]]);
  const storageModule = {
    getStorage(key) {
      calls.push(["get", key]);
      return entries.has(key) ? entries.get(key) : null;
    },
    async setStorage(key, data) {
      calls.push(["set", key, data]);
      entries.set(key, data);
      return 0;
    },
  };
  const data = { supports: (name) => name === "readFile" };
  const sdk = createPenSDK({
    falcon: { env: { deviceModel: "test" } },
    storageModule,
    modules: { data },
  });
  assert.equal(sdk.supports("data.readFile"), true);
  const page = sdk.page.scope(),
    source = {
      on(_name, fn) {
        this.fn = fn;
      },
      off() {
        this.fn = null;
      },
    };
  page.listen(source, "input", (n) => sdk.kv.stage("font", String(n)));
  for (let i = 0; i < 1000; i++) {
    source.fn(i);
    assert.equal(sdk.kv.peek("font"), String(i));
    sdk.diagnostics.record("EIO");
    assert.equal(sdk.device.info().model, "test");
    assert.equal(sdk.supports("kv.readOptional"), true);
  }
  page.dispose();
  assert.deepEqual(calls, []);
  assert.equal(await sdk.kv.read("font"), "old");
  assert.equal(sdk.kv.peek("font"), "999");
  assert.equal(await sdk.kv.flush(), 1);
  assert.equal(await sdk.kv.flush(), 0);
  assert.equal(await sdk.kv.readOptional("font"), "999");
  assert.deepEqual(calls, [
    ["get", "font"],
    ["set", "font", "999"],
    ["get", "font"],
  ]);
});

for (const positional of [true, false]) {
  test(
    (positional ? "positional" : "Falcon") +
      " KV distinguishes absence, empty text and invalid replies without retries",
    async () => {
      let reply,
        calls = [];
      const storage = {
        getStorage(...args) {
          calls.push(args);
          return Promise.resolve(reply);
        },
      };
      const { kv } = createPenSDK(
        positional ? { storageModule: storage } : { falcon: { jsapi: { storage } } },
      );
      const request = positional ? ["k"] : [{ key: "k" }];
      reply = positional ? null : { data: null };
      assert.equal(await kv.readOptional("k"), null);
      await assert.rejects(kv.read("k"), code("EIO"));
      reply = positional ? "" : { data: "" };
      assert.equal(await kv.readOptional("k"), "");
      assert.equal(await kv.read("k"), "");
      assert.deepEqual(calls, [request, request, request, request]);
      for (reply of positional
        ? [undefined, false, 0, {}, [], { data: null }, { data: "value" }]
        : [
            null,
            undefined,
            "",
            0,
            [],
            {},
            Object.create({ data: null }),
            { data: undefined },
            { data: 1 },
            { data: null, error: "failed" },
            { data: "", success: false },
          ]) {
        calls = [];
        await assert.rejects(kv.readOptional("k"), code("EIO"));
        await assert.rejects(kv.read("k"), code("EIO"));
        assert.deepEqual(calls, [request, request]);
      }
      storage.getStorage = (...args) => {
        calls.push(args);
        throw Error("private host message");
      };
      calls = [];
      await assert.rejects(
        kv.readOptional("k"),
        (e) => e.code === "EIO" && !e.message.includes("private host message"),
      );
      await assert.rejects(kv.readOptional("pen_sdk_private"), code("EINVAL"));
      assert.deepEqual(calls, [request]);
    },
  );
}

test("explicit incomplete modules do not borrow methods from Falcon", async () => {
  const wrong = [],
    falcon = {
      jsapi: {
        storage: {
          getStorage(q) {
            wrong.push(q);
            return { data: "wrong" };
          },
          setStorage(q) {
            wrong.push(q);
          },
        },
      },
    };
  for (const storageModule of [
    {},
    null,
    undefined,
    {
      setStorage() {
        return 0;
      },
    },
  ]) {
    const sdk = createPenSDK({ falcon, storageModule });
    assert.equal(sdk.supports("kv.read"), false);
    assert.equal(sdk.supports("kv.readOptional"), false);
    await assert.rejects(sdk.kv.read("k"), code("ENOTSUP"));
    await assert.rejects(sdk.kv.readOptional("k"), code("ENOTSUP"));
  }
  const sdk = createPenSDK({ falcon, storageModule: { getStorage: () => null } });
  assert.equal(sdk.supports("kv.read"), true);
  assert.equal(sdk.supports("kv.flush"), false);
  sdk.kv.stage("k", "pending");
  await assert.rejects(sdk.kv.flush(), code("ENOTSUP"));
  assert.equal(sdk.kv.peek("k"), "pending");
  assert.deepEqual(wrong, []);
});

test("positional flush acknowledges only numeric zero; rejected staged writes remain retryable", async () => {
  let result;
  const calls = [],
    sdk = createPenSDK({
      storageModule: {
        async setStorage(...args) {
          calls.push(args);
          return result;
        },
      },
    });
  assert.equal(sdk.supports("kv.readOptional"), false);
  assert.equal(sdk.supports("kv.flush"), true);
  sdk.kv.stage("k", "");
  for (result of [undefined, null, false, true, {}, { success: true }, "0", 1, -1, NaN]) {
    await assert.rejects(sdk.kv.flush(), code("EIO"));
    assert.equal(sdk.kv.peek("k"), "");
    assert.deepEqual(calls.splice(0), [["k", ""]]);
  }
  result = 0;
  assert.equal(await sdk.kv.flush(), 1);
  assert.equal(sdk.kv.peek("k"), undefined);
  assert.deepEqual(calls, [["k", ""]]);
});

test("listen owns exactly its registered callback; early unsubscribe and page unload block late delivery", () => {
  const sdk = createPenSDK(),
    page = sdk.page.scope(),
    live = new Set(),
    offs = [],
    seen = [];
  assert.equal(sdk.supports("page.listen"), true);
  const source = {
    on(name, fn) {
      assert.equal(name, "sample");
      live.add(fn);
      return 123;
    },
    off(name, fn) {
      offs.push([name, fn]);
      live.delete(fn);
      fn("from off");
    },
  };
  const record = (...args) => seen.push(args);
  const first = page.listen(source, "sample", record),
    second = page.listen(source, "sample", record);
  const [one, two] = live;
  assert.equal(live.size, 2);
  one("a", 0);
  two("b", 1);
  first();
  first();
  one("late");
  assert.deepEqual([...live], [two]);
  two("active");
  page.emit("hide");
  two("hidden");
  page.emit("unload");
  page.dispose();
  second();
  two("late");
  assert.deepEqual(offs, [
    ["sample", one],
    ["sample", two],
  ]);
  assert.equal(live.size, 0);
  assert.deepEqual(seen, [["a", 0], ["b", 1], ["active"], ["hidden"]]);
  assert.throws(() => page.listen(source, "sample", record), code("ECLOSED"));
});

test("unload during synchronous on() delivery detaches even if the host installs the callback afterwards", () => {
  const page = createPageScope(),
    live = new Set(),
    seen = [],
    detached = [];
  const source = {
    on(name, fn) {
      fn("initial");
      live.add(fn);
      fn("after unload");
    },
    off(name, fn) {
      detached.push([name, fn]);
      live.delete(fn);
      fn("late");
    },
  };
  const stop = page.listen(source, "sample", (v) => {
    seen.push(v);
    page.dispose();
  });
  stop();
  assert.deepEqual(seen, ["initial"]);
  assert.equal(live.size, 0);
  assert.equal(detached.length, 1);
  assert.equal(detached[0][0], "sample");
});

test("listen validates both methods before registration and rolls back partially failed on()", () => {
  const page = createPageScope(),
    live = new Set();
  let calls = 0,
    late,
    hits = 0;
  const source = {
    on(_name, fn) {
      calls++;
      late = fn;
      live.add(fn);
      throw Error("private host message");
    },
    off(_name, fn) {
      live.delete(fn);
    },
  };
  assert.throws(() => page.listen({ on: source.on }, "event", () => {}), code("ENOTSUP"));
  assert.throws(() => page.listen({ off: source.off }, "event", () => {}), code("ENOTSUP"));
  assert.throws(() => page.listen(source, "", () => {}), code("EINVAL"));
  assert.throws(() => page.listen(source, "event", null), code("EINVAL"));
  assert.equal(calls, 0);
  assert.throws(
    () =>
      page.listen(source, "event", () => {
        hits++;
      }),
    (e) => e.code === "EIO" && !e.message.includes("private host message"),
  );
  late();
  page.dispose();
  assert.equal(calls, 1);
  assert.equal(live.size, 0);
  assert.equal(hits, 0);
});
