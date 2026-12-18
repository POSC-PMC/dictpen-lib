// @ts-nocheck
import { SDKError } from "../../core/universal/errors.js";

// A single application storage key: no caller-controlled string is ever a host path/key.
const KEY = "pen_sdk_private_volume_v1";
const MAX_BYTES = 1024 * 1024,
  MAX_ENTRIES = 512,
  MAX_IMAGE = 3 * MAX_BYTES;
const locks = new WeakMap();
const has = (o, k) => o != null && typeof o[k] === "function";
const uint = (n) => Number.isSafeInteger(n) && n >= 0;
const fail = (code, message) => {
  throw new SDKError(code, message);
};
const invalid = () => fail("EINVAL", "参数无效");
const denied = () => fail("EACCES", "不允许访问此路径");
const unsupported = () => fail("ENOTSUP", "缺少受支持的宿主能力");
const badImage = () => fail("EINTEGRITY", "私有卷格式或内容无效");
const io = () => fail("EIO", "宿主操作失败");
const noSpace = () => fail("ENOSPC", "存储空间或条目限额不足");
const codes = new Set([
  "EINVAL",
  "ENOTSUP",
  "EACCES",
  "EIO",
  "ECLOSED",
  "ETIMEDOUT",
  "EBUSY",
  "ENOSPC",
  "ECANCELLED",
  "EINTEGRITY",
]);
function hostError(error) {
  fail(error && codes.has(error.code) ? error.code : "EIO", "宿主操作失败");
}
async function call(fn) {
  try {
    return await fn();
  } catch (error) {
    hostError(error);
  }
}
function options(o, keys) {
  if (
    !o ||
    typeof o !== "object" ||
    Array.isArray(o) ||
    Object.keys(o).some((k) => !keys.includes(k))
  )
    invalid();
}
function bool(v) {
  if (v !== undefined && typeof v !== "boolean") invalid();
}
function path(p) {
  if (typeof p !== "string" || !p.length || p.length > 240) invalid();
  if (p === ".") return p;
  if (/^[\/\\]|[\\:%\x00-\x1f\x7f]/.test(p) || p.split("/").includes("..")) denied();
  if (p.split("/").some((s) => !s || s === "." || s.length > 80 || /[. ]$/.test(s))) invalid();
  try {
    encodeURIComponent(p);
  } catch {
    invalid();
  }
  return p;
}
const parent = (p) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : ".");
const temp = (p) => p.startsWith("tmp/");
const reserved = (p) => p === "." || p === "tmp";
function ordinary(p) {
  path(p);
  if (reserved(p) || temp(p)) denied();
}
const hexDigits = "0123456789abcdef";
const hexByte = (n) => hexDigits[n >>> 4] + hexDigits[n & 15];
function contentHex(value, limit) {
  if (typeof value === "string") {
    if (value.length > limit) noSpace();
    let uri;
    try {
      uri = encodeURIComponent(value);
    } catch {
      invalid();
    }
    let out = "";
    for (let i = 0; i < uri.length; ++i) {
      if (uri[i] === "%") {
        out += uri.slice(i + 1, i + 3).toLowerCase();
        i += 2;
      } else out += hexByte(uri.charCodeAt(i));
      if (out.length > 2 * limit) noSpace();
    }
    return out;
  }
  if (value instanceof ArrayBuffer) value = new Uint8Array(value);
  if (!(value instanceof Uint8Array)) invalid();
  if (value.byteLength > limit) noSpace();
  let out = "";
  for (let i = 0; i < value.length; i++) out += hexByte(value[i]);
  return out;
}
function fromHex(s) {
  const b = new Uint8Array(s.length / 2);
  for (let i = 0; i < b.length; ++i) b[i] = parseInt(s.slice(2 * i, 2 * i + 2), 16);
  return b;
}
const directory = (mtimeMs) => ({ type: "directory", mtimeMs });
const file = (hex, mtimeMs) => ({ type: "file", mtimeMs, hex });
const blank = () => ({
  next: 1,
  entries: new Map([
    [".", directory(0)],
    ["tmp", directory(0)],
  ]),
});
function unpack(raw) {
  if (typeof raw !== "string" || raw.length > MAX_IMAGE) badImage();
  try {
    const obj = JSON.parse(raw),
      vol = blank();
    if (
      !obj ||
      obj.v !== 1 ||
      !uint(obj.next) ||
      !obj.next ||
      !Array.isArray(obj.entries) ||
      obj.entries.length > MAX_ENTRIES
    )
      badImage();
    vol.next = obj.next;
    for (const item of obj.entries) {
      if (!Array.isArray(item) || item.length !== 2) badImage();
      const [p, e] = item;
      path(p);
      if (vol.entries.has(p) || !e || !uint(e.mtimeMs) || !["file", "directory"].includes(e.type))
        badImage();
      if (e.type === "file") {
        if (typeof e.hex !== "string" || e.hex.length % 2 || /[^0-9a-f]/.test(e.hex)) badImage();
      } else if (e.hex !== undefined) badImage();
      if (temp(p)) {
        if (
          e.type !== "file" ||
          !/^tmp\/t-[1-9][0-9]*$/.test(p) ||
          Number(p.slice(6)) >= vol.next ||
          !uint(e.expiresAt)
        )
          badImage();
      } else if (e.expiresAt !== undefined) badImage();
      vol.entries.set(p, e);
    }
    for (const p of vol.entries.keys())
      if (vol.entries.get(parent(p))?.type !== "directory") badImage();
    if (used(vol) > MAX_BYTES) badImage();
    return vol;
  } catch {
    badImage();
  }
}
function used(v) {
  let n = 0;
  for (const e of v.entries.values()) if (e.type === "file") n += e.hex.length / 2;
  return n;
}
function pack(v) {
  return JSON.stringify({
    v: 1,
    next: v.next,
    entries: [...v.entries].filter(([p]) => !reserved(p)),
  });
}
function entry(v, p, type) {
  const e = v.entries.get(p);
  if (!e) fail("EIO", "文件或目录不存在");
  if (type && e.type !== type) fail("EINVAL", "条目类型不匹配");
  return e;
}
function children(v, p) {
  const pre = p === "." ? "" : p + "/";
  return [...v.entries.keys()].filter((k) => k !== p && k.startsWith(pre));
}
function stamp(v, p, t) {
  const up = parent(p);
  if (!reserved(up)) entry(v, up, "directory").mtimeMs = t;
}

// RFC 1321 / FIPS 180-4. Input is bounded by the private volume size.
const SHA_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
const MD_K = Array.from({ length: 64 }, (_, i) =>
  Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000),
);
const MD_S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
const ror = (n, k) => (n >>> k) | (n << (32 - k));
function algorithm(a) {
  if (a !== "md5" && a !== "sha256") invalid();
  return a;
}
export function hashBytes(
  bytes: Uint8Array | ArrayBuffer,
  algorithmName: "sha256" | "md5" = "sha256",
): string {
  const little = algorithm(algorithmName) === "md5";
  if (bytes instanceof ArrayBuffer) bytes = new Uint8Array(bytes);
  if (!(bytes instanceof Uint8Array)) invalid();
  if (bytes.length > 16 * 1024 * 1024) noSpace();
  const n = bytes.length,
    full = n - (n % 64),
    end = new Uint8Array(n % 64 < 56 ? 64 : 128);
  const input = new DataView(bytes.buffer, bytes.byteOffset, n),
    tail = new DataView(end.buffer);
  end.set(bytes.subarray(full));
  end[n % 64] = 128;
  tail.setUint32(end.length - (little ? 8 : 4), n * 8, little);
  const h = little
    ? [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476]
    : [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
        0x5be0cd19,
      ];
  const w = new Uint32Array(64);
  for (let pos = 0; pos < full + end.length; pos += 64) {
    const view = pos < full ? input : tail,
      offset = pos < full ? pos : pos - full;
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, little);
    let [a, b, c, d, e, f, g, j] = h;
    if (little) {
      for (let i = 0; i < 64; i++) {
        const round = i >>> 4;
        const z =
          round === 0
            ? (b & c) | (~b & d)
            : round === 1
              ? (d & b) | (~d & c)
              : round === 2
                ? b ^ c ^ d
                : c ^ (b | ~d);
        const k =
          round === 0
            ? i
            : round === 1
              ? (5 * i + 1) & 15
              : round === 2
                ? (3 * i + 5) & 15
                : (7 * i) & 15;
        const next = (b + ror((a + z + MD_K[i] + w[k]) | 0, 32 - MD_S[round * 4 + (i & 3)])) | 0;
        a = d;
        d = c;
        c = b;
        b = next;
      }
    } else {
      for (let i = 16; i < 64; i++) {
        const x = w[i - 15],
          y = w[i - 2];
        w[i] =
          w[i - 16] +
          (ror(x, 7) ^ ror(x, 18) ^ (x >>> 3)) +
          w[i - 7] +
          (ror(y, 17) ^ ror(y, 19) ^ (y >>> 10));
      }
      for (let i = 0; i < 64; i++) {
        const t1 =
          (j + (ror(e, 6) ^ ror(e, 11) ^ ror(e, 25)) + ((e & f) ^ (~e & g)) + SHA_K[i] + w[i]) | 0;
        const t2 = ((ror(a, 2) ^ ror(a, 13) ^ ror(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        j = g;
        g = f;
        f = e;
        e = (d + t1) | 0;
        d = c;
        c = b;
        b = a;
        a = (t1 + t2) | 0;
      }
    }
    h[0] = (h[0] + a) | 0;
    h[1] = (h[1] + b) | 0;
    h[2] = (h[2] + c) | 0;
    h[3] = (h[3] + d) | 0;
    if (!little) {
      h[4] = (h[4] + e) | 0;
      h[5] = (h[5] + f) | 0;
      h[6] = (h[6] + g) | 0;
      h[7] = (h[7] + j) | 0;
    }
  }
  const result = new DataView(new ArrayBuffer(h.length * 4));
  h.forEach((x, i) => result.setUint32(i * 4, x, little));
  let out = "";
  for (let i = 0; i < result.byteLength; i++) out += hexByte(result.getUint8(i));
  return out;
}
function digestHex(hex, a) {
  return hashBytes(fromHex(hex), a);
}
function expected(check) {
  options(check, ["algorithm", "digest"]);
  const a = algorithm(check.algorithm),
    s = check.digest;
  if (typeof s !== "string" || s.length !== (a === "md5" ? 32 : 64) || /[^a-fA-F0-9]/.test(s))
    invalid();
  return { algorithm: a, digest: s.toLowerCase() };
}
class DigestMismatch extends SDKError {
  constructor() {
    super("EINTEGRITY", "摘要不匹配");
  }
}
function verifyHex(hex, check) {
  if (digestHex(hex, check.algorithm) !== check.digest) throw new DigestMismatch();
  return true;
}

function serial(previous, fn) {
  return (previous || Promise.resolve()).then(fn);
}
const readOps = new Set([
  "readFile",
  "exists",
  "stat",
  "readdir",
  "capacity",
  "watchLowSpace",
  "checksum",
  "verify",
]);
const writeOps = new Set([
  "writeFile",
  "appendFile",
  "mkdir",
  "rename",
  "rm",
  "createTempFile",
  "purgeExpired",
  "cleanupSession",
  "promoteTemp",
  "saveVerified",
]);
function memorySQL(host) {
  const ctor = host.sqlite3?.Database;
  return (
    host.sqliteMemory === true &&
    typeof ctor === "function" &&
    ["open", "exec", "prepare", "close"].every((k) => has(ctor.prototype, k))
  );
}
function sample(s) {
  if (!s || !uint(s.totalBytes) || !uint(s.availableBytes) || s.availableBytes > s.totalBytes) io();
  return { scope: "disk", totalBytes: s.totalBytes, availableBytes: s.availableBytes };
}

export function createData(config = {}) {
  options(config, ["host", "quotaBytes", "now"]);
  const { host = {}, quotaBytes = 256 * 1024, now = Date.now } = config;
  if (
    !host ||
    typeof host !== "object" ||
    !uint(quotaBytes) ||
    !quotaBytes ||
    quotaBytes > MAX_BYTES ||
    typeof now !== "function"
  )
    invalid();
  const store = host.storage,
    disk = host.disk,
    watchers = new Set(),
    owned = new Set();
  function supports(name) {
    if (name === "openDatabase") return memorySQL(host) || has(host, "openPrivateDatabase");
    if (name === "openMemoryDatabase") return memorySQL(host);
    if (name === "openPrivateDatabase") return has(host, "openPrivateDatabase");
    if (name === "diskCapacity") return has(disk, "capacity");
    if (name === "watchDiskLowSpace") return has(disk, "subscribe");
    if (!has(store, "getStorageKeys") || !has(store, "getStorage")) return false;
    return readOps.has(name) || (writeOps.has(name) && has(store, "setStorage"));
  }
  function clock() {
    const t = now();
    if (!uint(t)) io();
    return t;
  }
  function notify(s) {
    for (const fn of [...watchers]) fn(s);
  }
  const volume = (size) => ({
    scope: "volume",
    totalBytes: quotaBytes,
    availableBytes: Math.max(0, quotaBytes - size),
  });
  async function physical() {
    if (!supports("diskCapacity")) unsupported();
    return sample(await call(() => disk.capacity()));
  }
  function access(write, action) {
    if (!supports(write ? "writeFile" : "readFile")) unsupported();
    const work = serial(locks.get(store), async () => {
      const keys = await call(() => store.getStorageKeys());
      if (!Array.isArray(keys) || !keys.every((k) => typeof k === "string")) io();
      const present = keys.includes(KEY);
      const raw = present ? await call(() => store.getStorage(KEY)) : null;
      const v = present ? unpack(raw) : blank(),
        before = used(v),
        countBefore = v.entries.size;
      for (const p of owned) if (!v.entries.has(p)) owned.delete(p);
      const result = action(v, before);
      if (write) {
        const after = used(v);
        if ((after > quotaBytes && after >= before) || v.entries.size > MAX_ENTRIES + 2) noSpace();
        const image = pack(v);
        if (image.length > MAX_IMAGE) noSpace();
        if (raw !== image && (present || v.entries.size > 2 || v.next !== 1)) {
          const reclaiming = after < before || v.entries.size < countBefore;
          if (supports("diskCapacity") && !reclaiming) {
            const s = await physical();
            const length = encodeURIComponent(image).replace(/%[a-f0-9]{2}/gi, "_").length;
            if (s.availableBytes < length) noSpace();
          }
          if ((await call(() => store.setStorage(KEY, image))) !== 0) io();
        }
        notify(volume(after));
      }
      return result;
    });
    locks.set(
      store,
      work.catch(() => {}),
    );
    return work;
  }
  async function put(p, data, flag) {
    path(p);
    if (reserved(p)) denied();
    const hex = contentHex(data, quotaBytes);
    return access(true, (v) => {
      const e = v.entries.get(p);
      if (temp(p) && !e) denied();
      entry(v, parent(p), "directory");
      if (e && e.type !== "file") invalid();
      if (flag === "wx" && e) fail("EBUSY", "目标已存在");
      const t = clock();
      if (e) {
        e.hex = flag === "a" ? e.hex + hex : hex;
        e.mtimeMs = t;
      } else {
        v.entries.set(p, file(hex, t));
        stamp(v, p, t);
      }
    });
  }
  const api = {
    supports,
    async readFile<Encoding extends "utf8" | undefined = undefined>(
      p: string,
      encoding?: Encoding,
    ): Promise<Encoding extends "utf8" ? string : Uint8Array> {
      path(p);
      if (encoding !== undefined && encoding !== "utf8") invalid();
      return access(false, (v) => {
        const h = entry(v, p, "file").hex;
        if (!encoding) return fromHex(h);
        try {
          return decodeURIComponent(h.replace(/../g, "%$&"));
        } catch {
          fail("EINVAL", "文件并非有效的 UTF-8 文本");
        }
      });
    },
    async writeFile(p, b, o = {}) {
      options(o, ["flag"]);
      const f = o.flag === undefined ? "w" : o.flag;
      if (!["w", "wx", "a"].includes(f)) invalid();
      return put(p, b, f);
    },
    async appendFile(p, b) {
      return put(p, b, "a");
    },
    async exists(p) {
      path(p);
      return access(false, (v) => v.entries.has(p));
    },
    async stat(p) {
      path(p);
      return access(false, (v) => {
        const e = entry(v, p);
        return {
          path: p,
          type: e.type,
          size: e.type === "file" ? e.hex.length / 2 : 0,
          mtimeMs: e.mtimeMs,
        };
      });
    },
    async mkdir(p, o = {}) {
      ordinary(p);
      options(o, ["recursive"]);
      const { recursive } = o;
      bool(recursive);
      return access(true, (v) => {
        const t = clock();
        if (!recursive) {
          entry(v, parent(p), "directory");
          if (v.entries.has(p)) fail("EBUSY", "目标已存在");
        }
        let prefix = "";
        for (const part of p.split("/")) {
          prefix = prefix ? prefix + "/" + part : part;
          if (v.entries.has(prefix)) entry(v, prefix, "directory");
          else {
            v.entries.set(prefix, directory(t));
            stamp(v, prefix, t);
          }
        }
      });
    },
    async readdir(p = ".", o = {}) {
      path(p);
      options(o, ["recursive"]);
      const { recursive } = o;
      bool(recursive);
      return access(false, (v) => {
        entry(v, p, "directory");
        return children(v, p)
          .map((k) => (p === "." ? k : k.slice(p.length + 1)))
          .filter((k) => recursive || !k.includes("/"))
          .sort();
      });
    },
    async rename(from, to) {
      ordinary(from);
      ordinary(to);
      return access(true, (v) => {
        const e = entry(v, from);
        if (from === to) return;
        if (to.startsWith(from + "/")) invalid();
        entry(v, parent(to), "directory");
        if (v.entries.has(to)) fail("EBUSY", "目标已存在");
        const moved = [from, ...(e.type === "directory" ? children(v, from) : [])];
        for (const p of moved) {
          const dest = to + p.slice(from.length);
          path(dest);
          v.entries.set(dest, v.entries.get(p));
          v.entries.delete(p);
        }
        const t = clock();
        stamp(v, from, t);
        stamp(v, to, t);
      });
    },
    async rm(p, o = {}) {
      path(p);
      if (reserved(p)) denied();
      options(o, ["recursive", "force"]);
      const { recursive, force } = o;
      bool(recursive);
      bool(force);
      return access(true, (v) => {
        if (force && !v.entries.has(p)) return;
        const e = entry(v, p),
          sub = e.type === "directory" ? children(v, p) : [];
        if (sub.length && !recursive) fail("EBUSY", "目录非空");
        for (const k of sub) v.entries.delete(k);
        v.entries.delete(p);
        stamp(v, p, clock());
      });
    },
    async checksum(p, a = "sha256") {
      path(p);
      algorithm(a);
      return access(false, (v) => digestHex(entry(v, p, "file").hex, a));
    },
    async verify(p, check) {
      path(p);
      const c = expected(check);
      return access(false, (v) => verifyHex(entry(v, p, "file").hex, c));
    },
    async createTempFile(data = "", o = {}) {
      options(o, ["ttlMs"]);
      const ttl = o.ttlMs === undefined ? 3600000 : o.ttlMs;
      if (!uint(ttl) || !ttl) invalid();
      const h = contentHex(data, quotaBytes);
      const p = await access(true, (v) => {
        const t = clock();
        if (!uint(t + ttl) || !uint(v.next + 1)) invalid();
        const k = "tmp/t-" + v.next++;
        v.entries.set(k, { ...file(h, t), expiresAt: t + ttl });
        return k;
      });
      owned.add(p);
      return p;
    },
    async purgeExpired() {
      return access(true, (v) => {
        const t = clock();
        let n = 0;
        for (const [p, e] of v.entries)
          if (temp(p) && e.expiresAt <= t) {
            v.entries.delete(p);
            n++;
          }
        return n;
      });
    },
    async cleanupSession() {
      return access(true, (v) => {
        let n = 0;
        for (const p of owned) if (v.entries.delete(p)) n++;
        return n;
      });
    },
    async promoteTemp(p, to, check) {
      path(p);
      if (!temp(p)) denied();
      ordinary(to);
      const c = expected(check);
      return access(true, (v) => {
        const e = entry(v, p, "file"),
          t = clock();
        if (t >= e.expiresAt) fail("ECLOSED", "临时文件已到期");
        entry(v, parent(to), "directory");
        if (v.entries.has(to)) fail("EBUSY", "目标已存在");
        verifyHex(e.hex, c);
        v.entries.set(to, file(e.hex, t));
        v.entries.delete(p);
        stamp(v, to, t);
      });
    },
    async saveVerified(to, check, source, o = {}) {
      ordinary(to);
      const c = expected(check);
      options(o, ["retries"]);
      const { retries = 1 } = o;
      if (typeof source !== "function" || !uint(retries) || retries > 2) invalid();
      if (!supports("saveVerified")) unsupported();
      // Fail before fetching for a target that already exists; promoteTemp checks again at commit.
      await access(false, (v) => {
        entry(v, parent(to), "directory");
        if (v.entries.has(to)) fail("EBUSY", "目标已存在");
      });
      for (let attempt = 1; ; attempt++) {
        const payload = await call(() => source(attempt)),
          p = await api.createTempFile(payload);
        try {
          await api.promoteTemp(p, to, c);
          return to;
        } catch (error) {
          await api.rm(p, { force: true });
          if (!(error instanceof DigestMismatch) || attempt > retries) throw error;
        }
      }
    },
    async capacity(scope = "volume") {
      if (scope === "disk") return physical();
      if (scope !== "volume") invalid();
      return access(false, (_v, n) => {
        const s = volume(n);
        notify(s);
        return s;
      });
    },
    watchLowSpace(threshold, listener, scope = "volume") {
      if (!uint(threshold) || typeof listener !== "function" || !["disk", "volume"].includes(scope))
        invalid();
      if (!supports(scope === "disk" ? "watchDiskLowSpace" : "watchLowSpace")) unsupported();
      let low = false,
        active = true,
        off;
      function observe(value) {
        if (!active) return;
        try {
          const s = scope === "disk" ? sample(value) : value,
            next = s.availableBytes <= threshold,
            emit = next && !low;
          low = next;
          if (emit) listener({ ...s });
        } catch {
          /* bad push samples/listener failures never corrupt a commit */
        }
      }
      if (scope === "disk") {
        try {
          off = disk.subscribe(observe);
        } catch (e) {
          active = false;
          hostError(e);
        }
        if (typeof off !== "function") {
          active = false;
          io();
        }
      } else {
        watchers.add(observe);
        off = () => watchers.delete(observe);
      }
      return () => {
        if (active) {
          active = false;
          try {
            off();
          } catch (e) {
            hostError(e);
          }
        }
      };
    },
    async openDatabase(name = ":memory:") {
      return openSql(host, name);
    },
  };
  return Object.freeze(api);
}

// Never accept SQL strings, expressions, URIs or file paths from the application.
const id = (s) => {
  if (typeof s !== "string" || !/^[A-Za-z][A-Za-z0-9_]{0,47}$/.test(s)) invalid();
  return '"' + s + '"';
};
const table = (s) => {
  id(s);
  return '"pen_' + s + '"';
};
function pairs(record, empty = false) {
  if (
    !record ||
    typeof record !== "object" ||
    Array.isArray(record) ||
    ![null, Object.prototype].includes(Object.getPrototypeOf(record))
  )
    invalid();
  const keys = Object.keys(record);
  if ((!empty && !keys.length) || keys.length > 32) invalid();
  return keys.map((k) => [id(k), record[k]]);
}
const validScalar = (v) =>
  v === null ||
  (typeof v === "string" && v.length <= 65536) ||
  (typeof v === "number" && Number.isFinite(v));
function scalar(v) {
  if (!validScalar(v)) invalid();
  return v;
}
function condition(record, allowEmpty) {
  const p = pairs(record, allowEmpty),
    sql = p.map(([k]) => k + " IS ?").join(" AND ");
  return { sql: sql ? " WHERE " + sql : "", args: p.map((x) => scalar(x[1])) };
}
async function openSql(host, name) {
  let db;
  if (name === ":memory:") {
    if (!memorySQL(host)) unsupported();
    db = await call(() => new host.sqlite3.Database());
  } else {
    if (typeof name !== "string") invalid();
    path(name);
    id(name);
    if (!has(host, "openPrivateDatabase")) unsupported();
    db = await call(() => host.openPrivateDatabase(name));
  }
  try {
    if (!has(db, "exec") || !has(db, "prepare") || !has(db, "close")) unsupported();
    if (name === ":memory:") {
      if (!has(db, "open")) unsupported();
      if ((await call(() => db.open(":memory:"))) !== 0) io();
    }
    if ((await call(() => db.exec("PRAGMA temp_store=MEMORY"))) !== 0) io();
  } catch (err) {
    if (has(db, "close"))
      try {
        await db.close();
      } catch {}
    throw err;
  }
  let tail = Promise.resolve(),
    closing = null,
    stopped = false;
  function queue(fn) {
    if (stopped) fail("ECLOSED", "数据库已关闭");
    const work = serial(tail, fn);
    tail = work.catch(() => {});
    return work;
  }
  async function stmt(sql, args, read) {
    const st = await call(() => db.prepare(sql));
    if (!has(st, "finalize")) io();
    try {
      if (args.length) {
        if (!has(st, "bind")) unsupported();
        const r = await call(() => st.bind(args));
        if (r !== 0 && !Array.isArray(r)) io();
      }
      if (!has(st, read ? "all" : "run")) unsupported();
      if (!read) {
        if ((await call(() => st.run())) !== 0) io();
        return;
      }
      const rows = await call(() => st.all());
      if (!Array.isArray(rows) || rows.length > args[args.length - 1]) io();
      if (!rows.length) return [];
      let names;
      if (Array.isArray(rows[0])) {
        if (!has(st, "columnNameList")) unsupported();
        names = await call(() => st.columnNameList());
        if (!Array.isArray(names)) io();
      }
      return rows.map((row) => {
        if (!row || typeof row !== "object" || Array.isArray(row) !== !!names) io();
        const keys = names || Object.keys(row);
        if (!keys.length || keys.length > 32 || (names && names.length !== row.length)) io();
        const out = Object.create(null);
        for (let i = 0; i < keys.length; i++) {
          const k = keys[i],
            value = names ? row[i] : row[k];
          if (
            typeof k !== "string" ||
            !/^[A-Za-z][A-Za-z0-9_]{0,47}$/.test(k) ||
            !validScalar(value)
          )
            io();
          out[k] = value;
        }
        return out;
      });
    } finally {
      const r = await call(() => st.finalize());
      if (r !== 0 && r !== "FINALIZED") io();
    }
  }
  return Object.freeze({
    async createTable(t, columns) {
      const name = table(t),
        cols = pairs(columns).map(([k, type]) => {
          if (!["TEXT", "INTEGER", "REAL"].includes(type)) invalid();
          return k + " " + type;
        });
      return queue(async () => {
        if (
          (await call(() =>
            db.exec("CREATE TABLE IF NOT EXISTS " + name + " (" + cols.join(",") + ")"),
          )) !== 0
        )
          io();
      });
    },
    async insert(t, row) {
      const name = table(t),
        p = pairs(row);
      const args = p.map((x) => scalar(x[1]));
      return queue(() =>
        stmt(
          "INSERT INTO " +
            name +
            " (" +
            p.map((x) => x[0]).join(",") +
            ") VALUES (" +
            p.map(() => "?").join(",") +
            ")",
          args,
          false,
        ),
      );
    },
    async select(t, o = {}) {
      const name = table(t);
      options(o, ["where", "limit"]);
      const where = condition(o.where === undefined ? {} : o.where, true),
        limit = o.limit === undefined ? 100 : o.limit;
      if (!uint(limit) || limit > 1000) invalid();
      return queue(() =>
        stmt("SELECT * FROM " + name + where.sql + " LIMIT ?", [...where.args, limit], true),
      );
    },
    async update(t, values, where) {
      const name = table(t),
        p = pairs(values),
        w = condition(where, false),
        args = [...p.map((x) => scalar(x[1])), ...w.args];
      return queue(() =>
        stmt("UPDATE " + name + " SET " + p.map((x) => x[0] + "=?").join(",") + w.sql, args, false),
      );
    },
    async remove(t, where) {
      const name = table(t),
        w = condition(where, false);
      return queue(() => stmt("DELETE FROM " + name + w.sql, w.args, false));
    },
    close() {
      stopped = true;
      if (!closing) {
        closing = tail
          .then(async () => {
            const r = await call(() => db.close());
            if (r !== "OK" && r !== "CLOSED") io();
          })
          .catch((err) => {
            closing = null;
            throw err;
          });
      }
      return closing;
    },
  });
}
