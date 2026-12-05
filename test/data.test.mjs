import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto"; // 仅作为测试预言机
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { createData, hashBytes } from "../dist/features/storage/universal/data.js";

test("TypeScript 严格检查摘要、读取重载和禁止的输入（不生成文件）", (t) => {
  const require = createRequire(import.meta.url);
  let ts;
  try {
    ts = require(process.env.SDK_TEST_TYPESCRIPT || "typescript");
  } catch (e) {
    if (process.env.SDK_TEST_TYPESCRIPT) throw e;
    return t.skip("未安装可选 TypeScript 编译器");
  }
  if (!ts.ScriptTarget) return t.skip("TypeScript 7 API 与旧测试夹具不兼容");
  const filename = fileURLToPath(
    new URL("./data-contract.virtual.mts", import.meta.url),
  ).replaceAll("\\", "/");
  const source = `import { createData, hashBytes } from '../dist/features/storage/universal/data.js'
    const h: string = hashBytes(new Uint8Array(0)); hashBytes(new ArrayBuffer(0), 'md5');
    // @ts-expect-error 仅接受二进制
    hashBytes('text');
    // @ts-expect-error 不支持 sha1
    hashBytes(new Uint8Array(0), 'sha1');
    const d = createData(); const b: Promise<Uint8Array> = d.readFile('a'); const s: Promise<string> = d.readFile('a','utf8');
    // @ts-expect-error 不接受物理路径或 SQLite exec 句柄
    (await d.openDatabase()).exec('anything');`;
  const opts = {
    strict: true,
    noEmit: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    types: [],
  };
  const host = ts.createCompilerHost(opts),
    orig = host.getSourceFile.bind(host);
  host.getSourceFile = (name, ...args) =>
    name.replaceAll("\\", "/") === filename
      ? ts.createSourceFile(name, source, opts.target, true)
      : orig(name, ...args);
  const program = ts.createProgram([filename], opts, host);
  assert.deepEqual(
    ts
      .getPreEmitDiagnostics(program)
      .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n")),
    [],
  );
});

const fails = (p, code) => assert.rejects(p, (e) => e.code === code);
function fixture(options = {}) {
  const kv = new Map([["unrelated", "do-not-read"]]),
    calls = [];
  const storage = {
    async getStorageKeys() {
      calls.push(["keys"]);
      return [...kv.keys()];
    },
    async getStorage(k) {
      calls.push(["get", k]);
      assert.notEqual(k, "unrelated");
      return kv.get(k);
    },
    async setStorage(k, v) {
      calls.push(["set", k]);
      assert.notEqual(k, "unrelated");
      kv.set(k, v);
      return 0;
    },
  };
  const data = createData({ host: { storage }, ...options });
  return { data, kv, calls, storage };
}
const hash = (a, b) => createHash(a).update(b).digest("hex");

test("只按实际宿主方法报告支持；探测、订阅不读盘", async () => {
  const { data, calls } = fixture();
  for (const key of ["readFile", "writeFile", "mkdir", "promoteTemp", "watchLowSpace"])
    assert.equal(data.supports(key), true);
  for (const key of ["diskCapacity", "watchDiskLowSpace", "openDatabase", "constructor", "fs"])
    assert.equal(data.supports(key), false);
  data.watchLowSpace(5, () => {})();
  assert.deepEqual(calls, []);
  const unsafe = createData({
    host: {
      fs: {
        readFile() {
          assert.fail();
        },
      },
      sqlite3: { Database: class {} },
    },
  });
  for (const key of ["capacity", "readFile", "writeFile", "openDatabase"])
    assert.equal(unsafe.supports(key), false);
  await fails(unsafe.readFile("file"), "ENOTSUP");
  await fails(unsafe.openDatabase(":memory:"), "ENOTSUP");
  await fails(data.capacity("disk"), "ENOTSUP");
});

test("统一拒绝不安全路径，不把调用方路径交给宿主", async () => {
  const { data, calls } = fixture();
  for (const p of [
    "/etc/a",
    "../a",
    "a/../c",
    "C:/a",
    "a\\b",
    "file:///a",
    "%2e%2e/a",
    "a\0b",
    "a//b",
    "a/./b",
    "a/",
  ]) {
    await assert.rejects(data.readFile(p), (e) => ["EINVAL", "EACCES"].includes(e.code));
  }
  await fails(data.rm(".", { recursive: true }), "EACCES");
  await fails(data.rm("tmp", { recursive: true }), "EACCES");
  assert.deepEqual(calls, []);
});

test("文本/二进制 CRUD、目录树、元数据、跨实例串行提交", async () => {
  let t = 100;
  const { data, storage, kv } = fixture({ now: () => t });
  const other = createData({ host: { storage } });
  await data.mkdir("笔记/今天", { recursive: true });
  await data.writeFile("笔记/今天/文", "你");
  t++;
  await data.appendFile("笔记/今天/文", "好");
  const s = await data.stat("笔记/今天/文");
  assert.equal(s.path, "笔记/今天/文");
  assert.equal(s.mtimeMs, 101);
  assert.equal(s.size, 6);
  assert.equal(s.type, "file");
  assert.equal(await other.readFile(s.path, "utf8"), "你好");
  assert.deepEqual(await data.readdir("笔记", { recursive: true }), ["今天", "今天/文"]);
  await fails(data.writeFile(s.path, "x", { flag: "wx" }), "EBUSY");
  await fails(data.rm("笔记"), "EBUSY");
  await data.rename("笔记", "归档");
  assert.equal(await data.exists(s.path), false);
  await Promise.all([
    data.appendFile("b", Uint8Array.of(0)),
    other.appendFile("b", Uint8Array.of(255)),
  ]);
  assert.deepEqual(await other.readFile("b"), Uint8Array.of(0, 255));
  await data.rm("归档", { recursive: true });
  assert.equal(await data.exists("归档"), false);
  assert.equal(kv.get("unrelated"), "do-not-read");
});

test("独立内存摘要支持偏移视图、ArrayBuffer 与网络载荷，拒绝隐式转换", () => {
  const bytes = Uint8Array.from({ length: 1024 * 1024 + 100 }, (_, i) => i & 255),
    view = bytes.subarray(3, bytes.length - 5);
  for (const a of ["sha256", "md5"]) assert.equal(hashBytes(view, a), hash(a, view));
  assert.equal(hashBytes(new ArrayBuffer(0)), hash("sha256", ""));
  assert.throws(
    () => hashBytes("abc"),
    (e) => e.code === "EINVAL",
  );
  assert.throws(
    () => hashBytes(bytes, "md7"),
    (e) => e.code === "EINVAL",
  );
});

test("MD5 和 SHA256 结果按字节与独立实现一致（含多块、填充边界）", async () => {
  const { data } = fixture();
  for (const n of [0, 1, 55, 56, 63, 64, 65, 120, 1024]) {
    const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 137) & 255);
    await data.writeFile("bytes", bytes);
    for (const a of ["md5", "sha256"]) {
      const digest = hash(a, bytes);
      assert.equal(await data.checksum("bytes", a), digest);
      assert.equal(
        await data.verify("bytes", { algorithm: a, digest: digest.toUpperCase() }),
        true,
      );
    }
  }
  await fails(data.verify("bytes", { algorithm: "md5", digest: "0".repeat(32) }), "EINTEGRITY");
  await fails(data.checksum("bytes", "sha1"), "EINVAL");
});

test("受管理 tmp 校验并单次提交迁移，清理仅限到期或当前会话", async () => {
  let t = 1;
  const { data, storage, calls } = fixture({ now: () => t });
  const other = createData({ host: { storage }, now: () => t });
  const p = await data.createTempFile("pa", { ttlMs: 10 });
  await data.appendFile(p, "ck");
  await fails(data.rename(p, "pkg"), "EACCES");
  await fails(data.writeFile("tmp/arbitrary", "x"), "EACCES");
  await fails(
    data.promoteTemp(p, "pkg", { algorithm: "sha256", digest: "0".repeat(64) }),
    "EINTEGRITY",
  );
  assert.equal(await data.exists("pkg"), false);
  assert.equal(await data.exists(p), true);
  const writes = calls.filter((x) => x[0] === "set").length;
  await data.promoteTemp(p, "pkg", { algorithm: "sha256", digest: hash("sha256", "pack") });
  assert.equal(calls.filter((x) => x[0] === "set").length, writes + 1);
  assert.equal(await data.exists(p), false);
  assert.equal(await data.readFile("pkg", "utf8"), "pack");
  const mine = await data.createTempFile(),
    foreign = await other.createTempFile("x", { ttlMs: 5 });
  assert.equal(await data.cleanupSession(), 1);
  assert.equal(await data.exists(mine), false);
  assert.equal(await data.exists(foreign), true);
  t = 6;
  assert.equal(await data.purgeExpired(), 1);
  assert.equal(await data.exists(foreign), false);
  assert.equal(await data.exists("pkg"), true);
});

test("容量按内容字节、越界不改原卷；低容量仅在进入阈值触发，可取消", async () => {
  const { data } = fixture({ quotaBytes: 5 });
  const seen = [];
  const off = data.watchLowSpace(2, (x) => seen.push(x.availableBytes));
  assert.deepEqual(await data.capacity(), { scope: "volume", totalBytes: 5, availableBytes: 5 });
  await data.writeFile("a", "abc");
  await data.appendFile("a", "x");
  await fails(data.appendFile("a", "yz"), "ENOSPC");
  assert.equal(await data.readFile("a", "utf8"), "abcx");
  await data.rm("a");
  await data.writeFile("b", "12345");
  off();
  off();
  await data.rm("b");
  await data.writeFile("c", "12345");
  assert.deepEqual(seen, [2, 0]);
});

test("物理盘仅暴露可信容量样本/真实事件；低空间时不向 KV 提交", async () => {
  const { storage, kv } = fixture();
  let listener,
    free = 0,
    offCount = 0;
  const disk = {
    capacity: () => ({ totalBytes: 100000, availableBytes: free }),
    subscribe(fn) {
      listener = fn;
      return () => {
        offCount++;
      };
    },
  };
  const d = createData({ host: { storage, disk } });
  assert.equal(d.supports("diskCapacity"), true);
  assert.equal(d.supports("watchDiskLowSpace"), true);
  await fails(d.writeFile("a", "abc"), "ENOSPC");
  assert.equal(kv.size, 1);
  free = 9000;
  await d.writeFile("a", "abc");
  let count = 0;
  const off = d.watchLowSpace(
    2,
    (x) => {
      assert.equal(x.scope, "disk");
      count++;
    },
    "disk",
  );
  listener({ totalBytes: 99, availableBytes: 2 });
  listener({ totalBytes: 99, availableBytes: 1 });
  off();
  off();
  listener({ totalBytes: 99, availableBytes: 0 });
  assert.equal(count, 1);
  assert.equal(offCount, 1);
  free = 0;
  await fails(d.writeFile("a", "xyz"), "ENOSPC");
  assert.equal(await d.readFile("a", "utf8"), "abc");
  await d.rm("a");
  free = -1;
  await fails(d.capacity("disk"), "EIO");
});

test("未知/损坏卷与宿主失败不产生空卷覆盖、敏感异常不泄露", async () => {
  const { data, storage, kv } = fixture();
  await data.writeFile("a", "old");
  const k = [...kv.keys()].find((k) => k !== "unrelated");
  storage.setStorage = () => {
    throw Object.assign(Error("private details"), { code: "ENOSPC" });
  };
  await fails(data.writeFile("a", "new"), "ENOSPC");
  assert.equal(await data.readFile("a", "utf8"), "old");
  kv.set(k, '{"format":"unknown"}');
  await fails(data.writeFile("b", "oops"), "EINTEGRITY");
  assert.equal(kv.get(k), '{"format":"unknown"}');
  storage.getStorageKeys = () => {
    throw Error("private details");
  };
  await assert.rejects(
    data.exists("b"),
    (e) => e.code === "EIO" && !e.message.includes("private details"),
  );
});

test("真实主机 SQLite 内存引擎：限制 SQL 结构，参数绑定、CRUD 与关闭", async (t) => {
  let DatabaseSync;
  try {
    ({ DatabaseSync } = await import("node:sqlite"));
  } catch {
    return t.skip("主机无 node:sqlite");
  }
  let finalized = 0;
  class Database {
    open(name) {
      assert.equal(name, ":memory:");
      this.engine = new DatabaseSync(name);
      return 0;
    }
    exec(s) {
      this.engine.exec(s);
      return 0;
    }
    prepare(s) {
      const stmt = this.engine.prepare(s);
      let args = [];
      return {
        bind(a) {
          args = a;
          return [];
        },
        all: () => stmt.all(...args),
        run() {
          stmt.run(...args);
          return 0;
        },
        finalize() {
          finalized++;
          return 0;
        },
      };
    }
    close() {
      this.engine.close();
      return "OK";
    }
  }
  const d = createData({ host: { sqlite3: { Database }, sqliteMemory: true } });
  assert.equal(d.supports("openDatabase"), true);
  await fails(d.openDatabase("notes"), "ENOTSUP");
  await assert.rejects(d.openDatabase("/elsewhere.db"));
  const db = await d.openDatabase();
  await db.createTable("notes", { id: "INTEGER", body: "TEXT" });
  const text = "x'); DROP TABLE notes; --";
  await db.insert("notes", { id: 1, body: text });
  let rows = await db.select("notes", { where: { id: 1 } });
  assert.equal(rows[0].body, text);
  await db.update("notes", { body: "edit" }, { id: 1 });
  assert.equal((await db.select("notes"))[0].body, "edit");
  await fails(db.remove("notes", {}), "EINVAL");
  await fails(db.select("sqlite_schema; select 1"), "EINVAL");
  assert.equal(db.exec, undefined);
  await db.remove("notes", { id: 1 });
  assert.deepEqual(await db.select("notes"), []);
  assert.ok(finalized >= 6);
  await db.close();
  await db.close();
  await fails(db.select("notes"), "ECLOSED");
});

test("保守探测不完整 SQLite、非法宿主索引，空回收不写入", async () => {
  const { data, storage, kv } = fixture();
  assert.equal(await data.purgeExpired(), 0);
  assert.equal(await data.cleanupSession(), 0);
  assert.equal(kv.size, 1);
  const broken = createData({ host: { sqliteMemory: true, sqlite3: { Database: class {} } } });
  assert.equal(broken.supports("openDatabase"), false);
  storage.getStorageKeys = () => [null];
  await fails(data.writeFile("a", "oops"), "EIO");
  assert.equal(kv.size, 1);
});

test("损坏数据最多按指定次数重新获取；仅校验通过的临时文件变为目标", async () => {
  const { data } = fixture();
  const check = { algorithm: "sha256", digest: hash("sha256", "good") },
    seen = [];
  assert.equal(
    await data.saveVerified("result", check, (i) => {
      seen.push(i);
      return i === 1 ? "bad" : "good";
    }),
    "result",
  );
  assert.deepEqual(seen, [1, 2]);
  assert.deepEqual(await data.readdir("tmp"), []);
  const calls = [];
  await fails(
    data.saveVerified(
      "other",
      check,
      (i) => {
        calls.push(i);
        return "bad";
      },
      { retries: 2 },
    ),
    "EINTEGRITY",
  );
  assert.deepEqual(calls, [1, 2, 3]);
  assert.equal(await data.exists("other"), false);
  assert.deepEqual(await data.readdir("tmp"), []);
  let count = 0;
  await fails(
    data.saveVerified("other", check, () => {
      count++;
      throw Error("source unavailable");
    }),
    "EIO",
  );
  assert.equal(count, 1);
});

test("卷内无链接类型；损坏的链接记录不会传入任何主机路径方法", async () => {
  const { data, storage, kv } = fixture();
  await data.writeFile("x", "ok");
  const k = [...kv.keys()].find((k) => k !== "unrelated");
  const vol = JSON.parse(kv.get(k));
  vol.entries[0][1] = { type: "symlink", target: "/outside", mtimeMs: 0 };
  kv.set(k, JSON.stringify(vol));
  let accessed = 0;
  const d = createData({
    host: {
      storage,
      fs: {
        readFile() {
          accessed++;
        },
      },
    },
  });
  await fails(d.readFile("x"), "EINTEGRITY");
  await fails(d.rm("x"), "EINTEGRITY");
  assert.equal(accessed, 0);
});

test("提交排队前固定递归删除选项，不会因复用参数对象而扩大删除范围", async () => {
  const { data } = fixture();
  await data.mkdir("d");
  await data.writeFile("d/file", "v");
  const opt = { recursive: false };
  const result = data.rm("d", opt);
  opt.recursive = true;
  await fails(result, "EBUSY");
  assert.equal(await data.exists("d/file"), true);
});

test("SQLite 检查行数据形状，关闭失败后只允许重试关闭", async () => {
  let tries = 0,
    rows = [{ k: "value" }];
  const d = createData({
    host: {
      openPrivateDatabase: () => ({
        exec: () => 0,
        prepare: () => ({ bind: () => [], all: () => rows, finalize: () => 0 }),
        close: () => (++tries === 1 ? "error" : "OK"),
      }),
    },
  });
  const db = await d.openDatabase("sample");
  rows = [{ k: { unexpected: true } }];
  await fails(db.select("a"), "EIO");
  rows = [{ k: 1 }, { k: 2 }];
  await fails(db.select("a", { limit: 1 }), "EIO");
  await fails(db.close(), "EIO");
  await fails(db.select("a"), "ECLOSED");
  await db.close();
  assert.equal(tries, 2);
});

test("SQLite 失败仍 await finalize，close 与在途操作按序；不透传私有路径", async () => {
  const seq = [];
  let release;
  const db = await createData({
    host: {
      openPrivateDatabase(name) {
        assert.equal(name, "notes");
        return {
          exec: () => 0,
          prepare: () => ({
            bind: () => [],
            run: () =>
              new Promise((r) => {
                release = r;
              }),
            async finalize() {
              seq.push("finalize");
              return 0;
            },
          }),
          close() {
            seq.push("close");
            return "CLOSED";
          },
        };
      },
    },
  }).openDatabase("notes");
  const pending = db.insert("aa", { k: "v" });
  while (!release) await Promise.resolve();
  const closing = db.close();
  release("private error");
  await assert.rejects(pending, (e) => e.code === "EIO" && !e.message.includes("private"));
  await closing;
  assert.deepEqual(seq, ["finalize", "close"]);
});
