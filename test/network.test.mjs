import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { SDKError } from "../dist/features/core/universal/errors.js";
import {
  createNetwork,
  createFalconTransport,
  createDataDownloadStore,
} from "../dist/features/http/universal/network.js";
import { createData } from "../dist/features/storage/universal/data.js";

// No server, DNS, global fetch, firmware or automatic network fallback. All peers are functions.
const H = "https://app.invalid",
  W = "wss://app.invalid",
  U = `${H}/file`;
const bytes = (s) => new TextEncoder().encode(s);
const hash = (b) => createHash("sha256").update(b).digest("hex");
const err = (code) => (e) => e instanceof SDKError && e.code === code;
const response = (body, status = 200, headers = {}) => ({ body, status, headers });
const factory = (transport, options = {}) =>
  createNetwork({ appId: "demo", allowedOrigins: [H, W], transport, sha256: hash, ...options });
const dl = (text, options = {}) => ({
  url: U,
  size: bytes(text).length,
  sha256: hash(bytes(text)),
  ...options,
});
const tick = () => new Promise((r) => setImmediate(r));
function deferred() {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { resolve, promise };
}
function ranges(text, log) {
  return {
    range: true,
    request({ headers }) {
      const [a, b] = headers.range.slice(6).split("-").map(Number);
      log.push(a);
      return response(bytes(text).slice(a, b + 1), 206, {
        "Content-Range": `bytes ${a}-${b}/${bytes(text).length}`,
      });
    },
  };
}

test("HTTP exact origin, injection after policy check, no redirects or ambient transport", async () => {
  const seen = [],
    origins = [];
  const n = factory(
    {
      request: (q) => {
        seen.push(q);
        return response(bytes("ok"));
      },
    },
    {
      headersFor: (o) => {
        origins.push(o);
        return { Authorization: "token" };
      },
    },
  );
  for (const url of [`${H}.else.test`, "file:///tmp/a", "https://u@app.invalid", `${U}#frag`])
    await assert.rejects(n.request({ url }), err("EACCES"));
  await assert.rejects(n.request({ url: U, headers: { Host: "else.test" } }), err("EACCES"));
  await assert.rejects(n.request({ url: U, headers: { Test: "a\r\nb" } }), err("EINVAL"));
  assert.equal(seen.length, 0);
  const r = await n.request({ url: U });
  assert.deepEqual(r.body, bytes("ok"));
  assert.equal(seen[0].headers.authorization, "token");
  assert.equal(seen[0].redirect, "error");
  assert.ok(origins.every((o) => o === H));
  await assert.rejects(
    factory({
      request: () => response(bytes(""), 302, { location: "https://other.invalid" }),
    }).request({ url: U }),
    err("EACCES"),
  );
  await assert.rejects(factory(undefined).request({ url: U }), err("ENOTSUP"));
  assert.throws(() => n.onNetworkChange(() => {}), err("ENOTSUP"));
  n.close();
  await assert.rejects(n.request({ url: U }), err("ECLOSED"));
});

test("Falcon request maps formal object headers/statusCode/data; no guessed timeout, Range or WS", async () => {
  let actual;
  const http = {
    request(q) {
      actual = q;
      return Promise.resolve({
        statusCode: 200,
        headers: { "Content-Type": "text/plain" },
        data: bytes("ok").buffer,
      });
    },
  };
  await assert.rejects(factory(createFalconTransport(http)).request({ url: U }), err("ENOTSUP"));
  const n = factory(createFalconTransport(http, { redirectsDisabled: true }));
  const result = await n.request({ url: U, headers: { Accept: "text/plain" }, timeoutMs: 1001 });
  assert.deepEqual(
    { ...actual, headers: { ...actual.headers } },
    { url: U, method: "GET", headers: { accept: "text/plain" } },
  );
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, bytes("ok"));
  await assert.rejects(n.connectWebSocket({ url: W }), err("ENOTSUP"));
  await assert.rejects(n.download(dl("ok", { chunkSize: 1 })).result, err("ENOTSUP"));
  assert.deepEqual(await n.download(dl("ok")).result, bytes("ok"));
});

test("Falcon legacy statusCode reply retains body fallback when data is absent", async () => {
  const http = { request: () => ({ statusCode: 200, body: "回包" }) };
  const n = factory(createFalconTransport(http, { redirectsDisabled: true }));
  const result = await n.request({ url: U });
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, bytes("回包"));
  n.close();
});

test("GET retries bounded; POST requires explicit consent and is never replayed", async () => {
  let calls = 0;
  const t = {
    request() {
      calls++;
      throw Error("private token");
    },
  };
  const n = factory(t);
  await assert.rejects(
    n.request({ url: U, retries: 2 }),
    (e) => err("EIO")(e) && !e.message.includes("token"),
  );
  assert.equal(calls, 3);
  await assert.rejects(n.request({ url: U, method: "POST", body: bytes("secret") }), err("EACCES"));
  assert.equal(calls, 3);
  const auth = [];
  const approved = factory(t, {
    authorizeUpload: (i) => {
      auth.push(i);
      return true;
    },
  });
  await assert.rejects(
    approved.request({ url: U, method: "POST", body: bytes("s"), purpose: "share" }),
    err("EIO"),
  );
  assert.equal(calls, 4);
  assert.equal(auth[0].size, 1);
  await assert.rejects(approved.request({ url: U, method: "POST", retries: 1 }), err("EINVAL"));
});

test("timeout cancels logical request even if adapter never settles", async () => {
  let stopped = false;
  const n = factory({
    request({ signal }) {
      signal.subscribe(() => {
        stopped = true;
      });
      return new Promise(() => {});
    },
  });
  await assert.rejects(n.request({ url: U, timeoutMs: 5 }), err("ETIMEDOUT"));
  assert.equal(stopped, true);
});

test("WebSocket explicitly scoped, inbound copies, outbound consent, late events ignored", async () => {
  let peer,
    closes = 0,
    sent = [];
  const messages = [];
  const n = factory(
    {
      openSocket(q) {
        peer = q;
        return {
          send: (b) => sent.push(b),
          close: () => {
            closes++;
          },
        };
      },
    },
    { authorizeUpload: (i) => i.purpose === "chat" },
  );
  await assert.rejects(n.connectWebSocket({ url: "wss://other.invalid" }), err("EACCES"));
  const ws = await n.connectWebSocket({ url: W, onMessage: (b) => messages.push(b) });
  const b = bytes("a");
  peer.onMessage(b);
  b[0] = 0;
  await assert.rejects(ws.send(bytes("b"), "no"), err("EACCES"));
  await ws.send(bytes("b"), "chat");
  assert.equal(sent.length, 1);
  n.close();
  ws.close();
  peer.onMessage(bytes("x"));
  assert.equal(closes, 1);
  assert.deepEqual(messages, [bytes("a")]);
  await assert.rejects(ws.send(bytes("b"), "chat"), err("ECLOSED"));
});

test("offline priority FIFO, TTL, queue cap, cancellation and state subscription cleanup", async () => {
  let flip,
    unsub = 0;
  const order = [],
    events = [];
  const n = factory(
    {
      request: (q) => {
        order.push(q.url.slice(-1));
        return response(bytes("x"));
      },
    },
    {
      maxTasks: 4,
      networkState: {
        isOnline: () => false,
        subscribe: (fn) => {
          flip = fn;
          return () => unsub++;
        },
      },
    },
  );
  const off = n.onNetworkChange((b) => events.push(b));
  const add = (id, priority, more = {}) =>
    n.download(dl("x", { url: `${U}/${id}`, priority, ...more }));
  const a = add("a", 0),
    b = add("b", 5),
    c = add("c", 5),
    x = add("x", 9);
  assert.throws(() => add("n", 0), err("ENOSPC"));
  x.cancel();
  await assert.rejects(x.result, err("ECANCELLED"));
  const old = add("e", 9, { ttlMs: 5 });
  await assert.rejects(old.result, err("ETIMEDOUT"));
  assert.deepEqual(order, []);
  flip(true);
  await Promise.all([a.result, b.result, c.result]);
  assert.deepEqual(order, ["b", "c", "a"]);
  assert.deepEqual(events, [true]);
  off();
  n.close();
  assert.equal(unsub, 1);
});

test("Range pause/resume at acknowledged boundaries; copying and verified publication", async () => {
  const log = [],
    seen = [];
  const n = factory(ranges("abcde", log));
  const task = n.download(dl("abcde", { chunkSize: 2 }));
  task.onProgress((p) => {
    seen.push(p.transferred);
    if (p.transferred === 2) task.pause();
  });
  await tick();
  assert.equal(task.state, "paused");
  assert.deepEqual(log, [0]);
  task.resume();
  assert.deepEqual(await task.result, bytes("abcde"));
  assert.deepEqual(log, [0, 2, 4]);
  assert.deepEqual(seen, [2, 4, 5]);
});

test("corrupt whole download redownloads within one shared budget; malformed ranges not spliced", async () => {
  let i = 0;
  const n = factory({ request: () => response(bytes(i++ === 0 ? "no" : "ok")) });
  assert.deepEqual(await n.download(dl("ok", { retries: 1 })).result, bytes("ok"));
  assert.equal(i, 2);
  for (const r of [
    response(bytes("a")),
    response(bytes("a"), 206, { "content-range": "bytes 1-1/2" }),
  ]) {
    const bad = factory({ range: true, request: () => r });
    await assert.rejects(bad.download(dl("ab", { chunkSize: 1 })).result, err("EINTEGRITY"));
  }
});

test("close or cancel prevents late success and frees queue slots", async () => {
  let active;
  const gate = deferred();
  const n = factory({
    request: (q) => {
      active = q;
      return gate.promise;
    },
  });
  const t = n.download(dl("x"));
  const p = n.download(dl("y"));
  await tick();
  t.cancel();
  await assert.rejects(t.result, err("ECANCELLED"));
  assert.equal(active.signal.aborted, true);
  n.close();
  await assert.rejects(p.result, err("ECLOSED"));
  gate.resolve(response(bytes("x")));
  await tick();
  assert.equal(t.state, "cancelled");
});

test("upload needs consent; immutable bytes, idempotent offsets, ack validation, final receipt", async () => {
  const data = bytes("abcd"),
    receipt = { path: "uploads/item", size: 4, sha256: hash(data) },
    sent = [];
  let fails = true,
    grants = 0;
  const t = {
    uploadChunk(q) {
      sent.push([q.offset, [...q.body], q.uploadId]);
      if (q.offset === 2 && fails) {
        fails = false;
        throw Error();
      }
      return { offset: q.offset + q.body.length, ...(q.offset === 2 ? { receipt } : {}) };
    },
  };
  const options = { url: U, data, uploadId: "sample", purpose: "backup", chunkSize: 2, retries: 1 };
  await assert.rejects(factory(t).upload(options).result, err("EACCES"));
  assert.deepEqual(sent, []);
  const task = factory(t, {
    authorizeUpload: (i) => {
      grants++;
      return i.purpose === "backup";
    },
  }).upload(options);
  data.fill(0);
  assert.deepEqual(await task.result, receipt);
  assert.deepEqual(sent, [
    [0, [97, 98], "sample"],
    [2, [99, 100], "sample"],
    [2, [99, 100], "sample"],
  ]);
  assert.equal(grants, 1);
  const bad = factory(
    { uploadChunk: () => ({ offset: 2, receipt: { ...receipt, sha256: "0".repeat(64) } }) },
    { authorizeUpload: () => true },
  );
  await assert.rejects(bad.upload({ ...options, data: bytes("ab") }).result, err("EINTEGRITY"));
});

function updater(overrides = {}) {
  let current;
  const pins = [],
    files = new Map(),
    hits = [];
  function add(version, values, extra = {}) {
    const assets = Object.entries(values).map(([path, text]) => {
      const body = bytes(text),
        url = `${H}/${hash(body)}`;
      files.set(url, body);
      return { path, url, size: body.length, sha256: hash(body) };
    });
    const raw = bytes(JSON.stringify({ format: 1, appId: "demo", version, assets, ...extra }));
    pins.push(hash(raw));
    return raw;
  }
  const url = `${H}/manifest`;
  const make = () =>
    factory(
      {
        request: (q) => {
          hits.push(q.url);
          return response(q.url === url ? current : files.get(q.url));
        },
      },
      { manifestUrl: url, manifestPins: pins, ...overrides },
    );
  return {
    add,
    make,
    set: (v) => {
      current = v;
    },
    hits,
    files,
  };
}

test("pinned manifest only, opaque per-instance checks; explicit staged activation, delta and rollback", async () => {
  const u = updater(),
    v1 = u.add("1", { "assets/a.txt": "a", "assets/b.txt": "b" }),
    v2 = u.add(
      "2",
      { "assets/a.txt": "a", "assets/b.txt": "B" },
      { releases: { app: { version: "2", url: `${H}/official.amr`, sha256: "0".repeat(64) } } },
    );
  const n = u.make();
  u.set(v1);
  const one = await n.checkUpdate();
  await assert.rejects(u.make().stageUpdate(one), err("EACCES"));
  await n.stageUpdate(one);
  assert.equal(n.readAsset("assets/a.txt"), null);
  n.activateUpdate("1");
  assert.deepEqual(n.readAsset("assets/b.txt"), bytes("b"));
  u.set(v2);
  const two = await n.checkUpdate({ appVersion: "1" });
  const before = u.hits.length;
  await n.stageUpdate(two);
  assert.equal(u.hits.length - before, 1);
  assert.deepEqual(n.readAsset("assets/b.txt"), bytes("b"));
  n.activateUpdate("2");
  const copy = n.readAsset("assets/b.txt");
  copy.fill(0);
  assert.deepEqual(n.readAsset("assets/b.txt"), bytes("B"));
  assert.equal(n.getInstallHandoff(two, "app").version, "2");
  assert.ok(!u.hits.includes(`${H}/official.amr`));
  assert.equal(n.rollbackUpdate(), "1");
  assert.deepEqual(n.readAsset("assets/b.txt"), bytes("b"));
});

test("untrusted manifests, executable paths, other app IDs, remote origins and patch directives fail before assets", async () => {
  for (const [extra, values, code] of [
    [{ appId: "neighbor" }, {}, "EACCES"],
    [{}, { "assets/a.js": "code" }, "EACCES"],
    [{}, { "assets/../a.txt": "a" }, "EACCES"],
    [{ script: "run" }, {}, "EINVAL"],
    [
      {
        assets: [
          { path: "assets/a.txt", url: "https://other.invalid/a", size: 1, sha256: "0".repeat(64) },
        ],
      },
      {},
      "EACCES",
    ],
  ]) {
    const u = updater();
    u.set(u.add("1", values, extra));
    await assert.rejects(u.make().checkUpdate(), err(code));
    assert.equal(u.hits.length, 1);
  }
  const u = updater();
  u.add("1", {});
  u.set(bytes('{"format":1}'));
  await assert.rejects(u.make().checkUpdate(), err("EINTEGRITY"));
  assert.equal(u.hits.length, 1);
});

test("supports is method-specific, scope aware, honest about unknown features and closed state", () => {
  const none = createNetwork();
  assert.equal(none.supports("request"), false);
  assert.equal(none.supports("constructor"), false);
  const n = factory({ request() {} });
  assert.equal(n.supports("request"), true);
  assert.equal(n.supports("download"), true);
  assert.equal(n.supports("download.range"), false);
  assert.equal(n.supports("upload"), false);
  assert.equal(n.supports("checkUpdate"), false);
  assert.equal(n.supports("connectWebSocket"), false);
  n.close();
  assert.equal(n.supports("request"), false);
});

test("explicit save stages in app tmp, re-verifies before exclusive promotion; no hot-path disk or cross-instance handle", async () => {
  const calls = [];
  let corrupt = false;
  const n = factory(
    { request: () => response(bytes("ok")) },
    {
      downloadStore: {
        createTemp({ appId, bytes: data }) {
          calls.push(["tmp", appId]);
          return {
            read: () => (corrupt ? bytes("xx") : data),
            promote: (name) => calls.push(["data", name]),
            discard: () => calls.push(["discard"]),
          };
        },
      },
    },
  );
  const t = n.download(dl("ok"));
  await t.result;
  assert.deepEqual(calls, []);
  await assert.rejects(n.saveDownload(t, "../target"), err("EACCES"));
  await assert.rejects(factory({}).saveDownload(t, "file.dat"), err("EACCES"));
  assert.equal(await n.saveDownload(t, "file.dat"), "file.dat");
  corrupt = true;
  await assert.rejects(n.saveDownload(t, "other.dat"), err("EINTEGRITY"));
  assert.deepEqual(calls, [["tmp", "demo"], ["data", "file.dat"], ["tmp", "demo"], ["discard"]]);
});

test("built-in data adapter moves tmp into private data only on save, never overwrites", async () => {
  const db = new Map();
  let writes = 0;
  const data = createData({
    host: {
      storage: {
        getStorageKeys: () => [...db.keys()],
        getStorage: (k) => db.get(k),
        setStorage: (k, v) => {
          writes++;
          db.set(k, v);
          return 0;
        },
      },
    },
  });
  assert.throws(() => createDataDownloadStore("demo", createData()), err("ENOTSUP"));
  const n = factory(
    { request: () => response(bytes("ok")) },
    { downloadStore: createDataDownloadStore("demo", data) },
  );
  const task = n.download(dl("ok"));
  await task.result;
  assert.equal(writes, 0);
  await n.saveDownload(task, "one.bin");
  assert.deepEqual(await data.readFile("data/one.bin"), bytes("ok"));
  await assert.rejects(n.saveDownload(task, "one.bin"), err("EBUSY"));
  assert.deepEqual(await data.readFile("data/one.bin"), bytes("ok"));
});

test("only transient statuses retry; invalid receipt, static limits and duplicate session fail closed", async () => {
  let attempts = 0;
  const n = factory({ request: () => response(bytes(""), 404) }, { maxBytes: 4 });
  assert.throws(() => n.download(dl("12345")), err("EINVAL"));
  await assert.rejects(n.download(dl("12", { retries: 3 })).result, err("EIO"));
  const m = factory({
    request: () => {
      attempts++;
      return response(bytes("ok"), attempts === 1 ? 503 : 200);
    },
  });
  assert.deepEqual(await m.download(dl("ok", { retries: 1 })).result, bytes("ok"));
  assert.equal(attempts, 2);
  const o = { url: U, uploadId: "x", purpose: "send", data: bytes("a") };
  const u = factory({ uploadChunk: () => ({ offset: 0 }) }, { authorizeUpload: () => true });
  const task = u.upload(o);
  assert.throws(() => u.upload(o), err("EBUSY"));
  await assert.rejects(task.result, err("EINTEGRITY"));
});

test("closing while authorization is pending never sends data; expired socket handshake is disposed", async () => {
  let sent = 0,
    closes = 0;
  const auth = deferred(),
    opened = deferred();
  const n = factory(
    {
      request: () => {
        sent++;
        return response(bytes(""));
      },
      openSocket: () => opened.promise,
    },
    { authorizeUpload: () => auth.promise },
  );
  const p = n.request({ url: U, method: "POST", body: bytes("secret"), purpose: "once" });
  const s = n.connectWebSocket({ url: W });
  n.close();
  await assert.rejects(p, err("ECLOSED"));
  await assert.rejects(s, err("ECLOSED"));
  auth.resolve(true);
  opened.resolve({
    send() {},
    close() {
      closes++;
    },
  });
  await tick();
  assert.equal(sent, 0);
  assert.equal(closes, 1);
});

test("ordinary transfer and pinned resource checks work without Web APIs or an injected digest", async () => {
  const snap = new Map();
  const names = ["URL", "crypto", "TextDecoder", "fetch", "WebSocket"];
  const u = updater({ sha256: undefined });
  u.set(u.add("v1", { "assets/a.txt": "α" }));
  try {
    for (const name of names) snap.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    for (const name of names)
      Object.defineProperty(globalThis, name, { value: undefined, configurable: true });
    const n = u.make();
    const checked = await n.checkUpdate();
    await n.stageUpdate(checked);
    n.activateUpdate("v1");
    assert.deepEqual(n.readAsset("assets/a.txt"), bytes("α"));
    n.close();
    const urls = [];
    const m = factory(
      {
        request: (q) => {
          urls.push(q.url);
          return response(bytes("a"));
        },
      },
      { sha256: undefined },
    );
    await m.request({ url: "HTTPS://APP.INVALID:443?x=%e4%b8%ad" });
    assert.deepEqual(urls, [`${H}/?x=%e4%b8%ad`]);
    for (const url of [
      "http://0177.0.0.1/",
      "http://0x7f000001/",
      "https://app.invalid:0/a",
      "https://app.invalid/%0a",
      "https://app.invalid\\\\else.invalid",
      "https://app.invalid:65536/",
      "https://app.invalid/中",
    ])
      await assert.rejects(m.request({ url }), err("EINVAL"));
  } finally {
    for (const [name, desc] of snap) {
      if (desc) Object.defineProperty(globalThis, name, desc);
      else delete globalThis[name];
    }
  }
});

test("Falcon only opts in to proved timeout units, preserves UTF-8, refuses parsed/failed data", async () => {
  const sent = [];
  let value = { statusCode: 200, headers: {}, data: "字" };
  const http = {
    request: (q) => {
      sent.push(q);
      return value;
    },
  };
  const n = factory(
    createFalconTransport(http, { redirectsDisabled: true, timeoutUnit: "milliseconds" }),
    { authorizeUpload: () => true },
  );
  const result = await n.request({
    url: U,
    method: "POST",
    body: bytes("u"),
    purpose: "submit",
    timeoutMs: 81,
  });
  assert.equal(sent[0].timeout, 81);
  assert.deepEqual(new Uint8Array(sent[0].data), bytes("u"));
  assert.deepEqual(result.body, bytes("字"));
  value = { ...value, data: { json: true } };
  await assert.rejects(n.request({ url: U }), err("ENOTSUP"));
  value = { ...value, error: "private" };
  await assert.rejects(n.request({ url: U }), err("EIO"));
});

test("trusted verifier authenticates exact bytes before parsing; release metadata is not executable or fetchable as an asset", async () => {
  const allowed = new Set();
  const u = updater({
    manifestPins: [],
    verifyManifest: (raw, scope) => scope.appId === "demo" && allowed.has(hash(raw)),
  });
  const raw = u.add("v1", { "assets/icon.png": "image" });
  allowed.add(hash(raw));
  u.set(raw);
  const n = u.make();
  await n.stageUpdate(await n.checkUpdate());
  n.activateUpdate("v1");
  u.set(bytes("bad"));
  await assert.rejects(n.checkUpdate(), err("EINTEGRITY"));
  assert.deepEqual(n.readAsset("assets/icon.png"), bytes("image"));
  const v = updater();
  v.set(
    v.add(
      "x",
      {},
      {
        assets: [
          { path: "assets/icon.png", url: `${H}/sdk.amr`, sha256: hash(bytes("a")), size: 1 },
        ],
        releases: { sdk: { version: "r", url: `${H}/sdk.amr`, sha256: hash(bytes("a")) } },
      },
    ),
  );
  await assert.rejects(v.make().checkUpdate(), err("EACCES"));
  assert.equal(v.hits.length, 1);
});

test("failed staged update never replaces active assets; whole package never fetched", async () => {
  const u = updater(),
    old = u.add("1", { "assets/a.txt": "ok" }),
    bad = u.add("2", { "assets/a.txt": "no" });
  u.files.set(`${H}/${hash(bytes("no"))}`, bytes("xx"));
  const n = u.make();
  u.set(old);
  await n.stageUpdate(await n.checkUpdate());
  n.activateUpdate("1");
  u.set(bad);
  await assert.rejects(n.stageUpdate(await n.checkUpdate()), err("EINTEGRITY"));
  assert.throws(() => n.activateUpdate("2"), err("EINVAL"));
  assert.deepEqual(n.readAsset("assets/a.txt"), bytes("ok"));
});

test("documented native Falcon status/body normalizes to UTF-8 without bridge response keys", async () => {
  const sent = [];
  const http = {
    request(q) {
      sent.push(q);
      return { status: 200, headers: { "Content-Type": "text/plain" }, body: "原生 HTTP" };
    },
  };
  const n = factory(createFalconTransport(http, { redirectsDisabled: true }));
  const result = await n.request({ url: U, headers: { Accept: "text/plain" }, timeoutMs: 1001 });
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, bytes("原生 HTTP"));
  assert.equal(result.headers["content-type"], "text/plain");
  assert.deepEqual(sent, [{ url: U, method: "GET", headers: { accept: "text/plain" } }]);
});

test("documented native Falcon 403 remains an HTTP response", async () => {
  const n = factory(
    createFalconTransport(
      {
        request() {
          return {
            status: 403,
            headers: { "Content-Type": "application/json" },
            body: '{\"err\":\"denied\"}',
          };
        },
      },
      { redirectsDisabled: true },
    ),
  );
  const result = await n.request({ url: U });
  assert.equal(result.status, 403);
  assert.deepEqual(result.body, bytes('{\"err\":\"denied\"}'));
});

for (const [statusCode, status] of [
  [200, 403],
  [403, 200],
]) {
  test(`conflicting Falcon statusCode=${statusCode}/status=${status} fails integrity`, async () => {
    const n = factory(
      createFalconTransport(
        {
          request() {
            return {
              statusCode,
              status,
              headers: {},
              data: "not authorized",
              body: "not authorized",
            };
          },
        },
        { redirectsDisabled: true },
      ),
    );
    await assert.rejects(n.request({ url: U }), err("EINTEGRITY"));
  });
}
