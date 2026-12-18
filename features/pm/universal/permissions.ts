// @ts-nocheck
import { SDKError } from "../../core/universal/errors.js";

/*
 * 词典笔权限管理客户端。
 *
 * 边界说明（重要）：
 *   这一层只做"问询与申请"，不做强制。真正的拦截在内核层按 appid 判定。
 *   所以这里所有返回值都必须诚实反映"当前态"，不能替内核做假设：
 *   - deny 就是 deny，不能因为"用户可能想要"就报告 allow
 *   - 查询失败必须抛错，不能返回一个看起来合理的默认值
 *
 * 通道：http://127.0.0.1:18765
 *   之所以走 loopback 而不是 AF_UNIX：QuickJS 沙箱里没有 AF_UNIX，
 *   只有 falcon.http。这一点是实测结论，不是设计偏好。
 *
 * HTTP 通道只读：/v1/request 当前固定返回 403，因为 loopback HTTP 无法证明
 * 调用者身份。保留 request() 仅为 API 兼容；不能把可达或查询成功说成已授权。
 */

const BASE = "http://127.0.0.1:18765";
const CAP_RE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;
const APPID_RE = /^[0-9]{10,20}$/;
const STATE_RE = /^(deny|ask|allow|own_only|shared)$/;
const MAX_BODY = 65536;

/* 与 pm-protocol.h 的错误码映射保持一一对应，改一处必须改两处 */
const CODE = Object.freeze({
  EINVAL: "EINVAL",
  ENOTSUP: "ENOTSUP",
  EACCES: "EACCES",
  EIO: "EIO",
  ECLOSED: "ECLOSED",
  ETIMEDOUT: "ETIMEDOUT",
  EBUSY: "EBUSY",
  ENOSPC: "ENOSPC",
  ECANCELLED: "ECANCELLED",
  EINTEGRITY: "EINTEGRITY",
});

function fail(code, message) {
  throw new SDKError(code, message);
}
function check(ok, message) {
  if (!ok) fail("EINVAL", message);
}
function isRecord(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}
function recordReply(value) {
  if (!isRecord(value)) fail("EINTEGRITY", "expected reply object");
  return value;
}

/* State is service-reported, not caller authentication or proof of enforcement.
 * Old services omit the newer fields. Missing/null means unknown, never false/true. */
function serviceStateOf(raw) {
  const r = recordReply(raw);
  if (!Number.isSafeInteger(r.proto) || r.proto < 1) fail("EINTEGRITY", "invalid protocol version");
  const state = { proto: r.proto };
  for (const key of ["target", "kernel_backend", "request_identity", "kernel", "peer_appid"]) {
    if (r[key] != null && typeof r[key] !== "string") fail("EINTEGRITY", "invalid state " + key);
    state[key] = r[key] == null ? null : r[key];
  }
  for (const key of ["enforcing", "call_context_api"]) {
    if (r[key] != null && typeof r[key] !== "boolean") fail("EINTEGRITY", "invalid state " + key);
    state[key] = r[key] == null ? null : r[key];
  }
  for (const key of ["http_served", "http_rejected", "apps", "peer_pid"]) {
    if (r[key] != null && (!Number.isSafeInteger(r[key]) || r[key] < (key === "peer_pid" ? -1 : 0)))
      fail("EINTEGRITY", "invalid state " + key);
    state[key] = r[key] == null ? null : r[key];
  }
  return Object.freeze(state);
}

function eventNumber(value) {
  if (typeof value !== "number" && !(typeof value === "string" && /^[0-9]+$/.test(value)))
    fail("EINTEGRITY", "invalid event number");
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 0) fail("EINTEGRITY", "invalid event number");
  return number;
}

/*
 * 请求。httpx 由调用方注入，签名与 falcon 的 http.request 一致：
 *   httpx.request({url, method, headers, timeout}) -> native {status, body} or bridge {statusCode, data}
 *
 * 为什么要求注入而不是直接摸全局：
 *   SDK 的既有约定是"不读全局、不扫设备"（见 docs/architecture.md）。
 *   注入也便于桌面端用假实现做单元测试——这在本仓库的测试里已经在用。
 */
async function get(httpx, path, timeoutMs) {
  if (!httpx || typeof httpx.request !== "function") fail("ENOTSUP", "http module unavailable");
  if (typeof path !== "string" || !path.startsWith("/v1/")) fail("EINVAL", "invalid endpoint");

  let reply;
  try {
    reply = await httpx.request({
      url: BASE + path,
      method: "GET",
      headers: { accept: "application/json" },
      timeout: timeoutMs,
    });
  } catch (e) {
    // 连接被拒 = pm-guard 没跑；这和"权限被拒"是两件事，必须区分
    fail("ENOTSUP", "permission service unreachable");
  }

  if (!isRecord(reply)) fail("EIO", "malformed reply");
  const { statusCode, status: nativeStatus } = reply;
  if (statusCode !== undefined && nativeStatus !== undefined && statusCode !== nativeStatus)
    fail("EINTEGRITY", "conflicting HTTP status");
  const status = statusCode === undefined ? nativeStatus : statusCode;
  if (!Number.isInteger(status) || status < 100 || status > 599) fail("EIO", "invalid HTTP status");
  if (status !== 200) {
    /* 403 表示调用方身份不可信，这是权限问题而不是服务不可用 */
    if (status === 403) fail("EACCES", "caller not trusted");
    fail("EIO", "unexpected status " + status);
  }

  let text = statusCode === undefined ? reply.body : reply.data;
  // Preserve the existing bridge body fallback; native replies must supply body.
  if (statusCode !== undefined && text === undefined) text = reply.body;
  if (typeof text !== "string") fail("EIO", "missing body");
  if (text.length > MAX_BODY) fail("EINTEGRITY", "body too large");

  /*
   * 这里只保证"是合法 JSON"，不假设是对象：
   * /v1/capnames 返回的是数组。早期版本在这里强制要求对象，
   * 结果那个接口永远报 EINTEGRITY。形状校验交给各个调用点。
   */
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    fail("EINTEGRITY", "invalid json");
  }
  return parsed;
}

function appidOf(value) {
  check(typeof value === "string" && APPID_RE.test(value), "invalid appid");
  return value;
}

function capOf(value) {
  check(
    typeof value === "string" && value.length <= 64 && CAP_RE.test(value),
    "invalid capability name",
  );
  return value;
}

/*
 * 状态归一化。
 *
 * 服务端返回的是 pm-protocol 里的字符串；这里再按白名单校验一次。
 * 不认识的取值一律视为 deny——这是唯一安全的方向：
 * 如果将来服务端加了新状态而 SDK 没更新，报 deny 会让 app 少做事，
 * 报 allow 则可能让 app 在没权限时硬闯。
 */
function stateOf(raw) {
  if (typeof raw !== "string" || !STATE_RE.test(raw)) return "deny";
  return raw;
}

/*
 * 能力位映射。
 *
 * 这张表必须与 include/pm-protocol.h 的 PM_CAP_* 完全一致。
 * 放在模块末尾是为了让人一眼看到"这就是唯一需要同步的地方"。
 * 加新能力时：先改头文件，再改这里，再改 pm_policy.c 的 CAP_NAMES。
 */
const CAP_BIT = Object.freeze({
  "file.read_own": 0,
  "file.write_own": 1,
  "file.read_shared": 2,
  "file.write_shared": 3,
  "file.cross_app": 4,
  "file.system": 5,

  "exec.shell": 8,
  "proc.kill": 9,
  "proc.ptrace": 10,

  "net.connect": 16,
  "net.listen": 17,
  "net.any_host": 18,

  "dev.camera": 24,
  "dev.mic": 25,
  "dev.input_inject": 26,
  "dev.fb": 27,
  "dev.raw_mem": 28,
  "dev.bluetooth": 29,

  "sys.mount": 32,
  "sys.reboot": 33,
  "sys.module": 34,
  "sys.xattr": 35,
  "sys.clock": 36,

  "app.install": 40,
  "app.uninstall": 41,
  "app.start_other": 42,
});

/* Each hex digit carries four bits. Decode only that digit to preserve 64-bit masks. */
function maskHasBit(mask, bit) {
  const index = mask.length - 1 - (bit >>> 2);
  return index >= 0 && (Number.parseInt(mask[index], 16) & (1 << (bit & 3))) !== 0;
}

export function createPermissions(options = {}) {
  check(isRecord(options), "expected options object");
  const { http, timeoutMs = 2000 } = options;
  check(
    timeoutMs === undefined || (Number.isInteger(timeoutMs) && timeoutMs > 0 && timeoutMs <= 30000),
    "invalid timeout",
  );

  /*
   * 能力名清单。硬编码在这里只是为了"给出确定的接口面"，
   * 但 supports() 与 UI 应当用 listCapabilities() 取服务端清单，
   * 这样新增能力不需要发新版 SDK。
   */
  const KNOWN = Object.freeze([
    "file.read_own",
    "file.write_own",
    "file.read_shared",
    "file.write_shared",
    "file.cross_app",
    "file.system",
    "exec.shell",
    "proc.kill",
    "proc.ptrace",
    "net.connect",
    "net.listen",
    "net.any_host",
    "dev.camera",
    "dev.mic",
    "dev.input_inject",
    "dev.fb",
    "dev.raw_mem",
    "dev.bluetooth",
    "sys.mount",
    "sys.reboot",
    "sys.module",
    "sys.xattr",
    "sys.clock",
    "app.install",
    "app.uninstall",
    "app.start_other",
  ]);

  const api = {
    /* 仅探测查询通道可达性，不代表内核已强制执行或调用者身份可信。 */
    async available() {
      try {
        await get(http, "/v1/state", timeoutMs);
        return true;
      } catch {
        return false;
      }
    },

    /* 查询服务自报的状态。缺失字段为 null，绝不从 target/kernel 文本推断 enforcing。 */
    async state() {
      return serviceStateOf(await get(http, "/v1/state", timeoutMs));
    },

    /* 服务端支持的能力名清单。UI 据此动态渲染，不要硬编码。 */
    async listCapabilities() {
      const r = await get(http, "/v1/capnames", timeoutMs);
      if (!Array.isArray(r)) fail("EINTEGRITY", "invalid capability list");
      return r.map(capOf);
    },

    /*
     * 查一项能力。返回 'deny' | 'ask' | 'allow' | 'own_only' | 'shared'。
     * 注意：这里给的是"策略上的状态"，不等于"这次调用一定成功"——
     * 内核在同一时刻可能因为跨 app 兜底或一次性授权而做出不同判定。
     */
    async check(appid, capability) {
      const a = appidOf(appid),
        c = capOf(capability);
      const r = recordReply(await get(http, `/v1/check?appid=${a}&cap=${c}`, timeoutMs));
      if (r.appid !== a || r.cap !== c) fail("EINTEGRITY", "reply mismatch");
      return stateOf(r.state);
    },

    /* 查一个 app 的全部能力态，返回冻结的普通对象。 */
    async query(appid) {
      const a = appidOf(appid);
      const r = recordReply(await get(http, `/v1/caps?appid=${a}`, timeoutMs));
      if (r.appid !== a) fail("EINTEGRITY", "reply mismatch");
      /*
       * 服务端给的是掩码（allow/deny/ask）。这里把它展开成逐项状态，
       * 因为 SDK 使用者要的是"这个能力能不能用"，不是位运算。
       */
      const masks = {};
      for (const key of ["allow", "deny", "ask"]) {
        const raw = r[key];
        if (typeof raw !== "string" || !/^[0-9a-f]{1,16}$/.test(raw))
          fail("EINTEGRITY", "invalid mask");
        masks[key] = raw;
      }
      if (
        r.default_state !== undefined &&
        r.default_state !== "allow" &&
        r.default_state !== "deny"
      )
        fail("EINTEGRITY", "invalid default policy");
      const defaultState = r.default_state === undefined ? null : r.default_state;
      const detail = Object.create(null);
      for (let i = 0; i < KNOWN.length; i++) {
        const name = KNOWN[i];
        /* 与内核侧的能力位顺序必须一致；索引即位号映射的输入 */
        const bit = CAP_BIT[name];
        if (bit === undefined) continue;
        /*
         * 判定顺序必须与内核 fsguard_cap_decide 完全一致：
         * deny > ask > allow > 服务自报缺省；旧服务未提供缺省时保守 deny。
         * SDK 若用另一套顺序（比如 allow 优先），就会出现
         * "SDK 说能用、内核却拒绝"的分歧，而这种分歧在用户侧表现为
         * "点了允许还是被拦"，最难解释。
         */
        detail[name] = maskHasBit(masks.deny, bit)
          ? "deny"
          : maskHasBit(masks.ask, bit)
            ? "ask"
            : maskHasBit(masks.allow, bit)
              ? "allow"
              : defaultState || "deny";
      }
      return Object.freeze({ appid: a, capabilities: Object.freeze(detail), defaultState });
    },

    /*
     * 兼容的申请入口。当前真实 HTTP 服务固定 403 -> EACCES，不会登记申请。
     * 若兼容服务返回成功，也必须完整回显参数才能接受；状态原样返回，不推断授权。
     */
    async request(appid, capability, want) {
      const a = appidOf(appid),
        c = capOf(capability);
      check(typeof want === "string" && STATE_RE.test(want), "invalid desired state");
      const r = recordReply(
        await get(http, `/v1/request?appid=${a}&cap=${c}&want=${want}`, timeoutMs),
      );
      if (r.appid !== a || r.cap !== c || r.want !== want) fail("EINTEGRITY", "reply mismatch");
      if (typeof r.status !== "string" || !r.status.trim())
        fail("EINTEGRITY", "invalid request status");
      return Object.freeze({ appid: a, capability: c, want, status: r.status });
    },

    /*
     * 事件流（最近的拦截记录）。用于给用户解释"刚才为什么被拦了"。
     * since 参数当前未启用（服务端一次返回全部未读），保留是为了以后分页。
     */
    async events() {
      const r = recordReply(await get(http, "/v1/events", timeoutMs));
      if (!Array.isArray(r.events)) fail("EINTEGRITY", "invalid events");
      return Object.freeze(
        r.events.map((e) => {
          if (!isRecord(e)) fail("EINTEGRITY", "invalid event");
          return Object.freeze({
            seq: eventNumber(e.seq),
            timestamp: eventNumber(e.ts),
            decision: e.decision === 0 ? "allow" : e.decision === 1 ? "ask" : "deny",
            capability: typeof e.cap === "string" ? e.cap : "",
            appid: typeof e.appid === "string" ? e.appid : "",
            op: typeof e.op === "string" ? e.op : "",
            path: typeof e.path === "string" ? e.path : "",
          });
        }),
      );
    },

    /* 能力名是否在已知清单里。用于在调用前做本地校验，避免无谓的往返。 */
    supports(capability) {
      return typeof capability === "string" && KNOWN.includes(capability);
    },
  };

  return Object.freeze(api);
}
