// @ts-nocheck
import { SDKError } from "../../core/universal/errors.js";
import { hashBytes } from "../../storage/universal/data.js";
import { makeTransfers } from "./transfer.js";
import { makeUpdates } from "./update.js";

const fail = (code, message) => {
  throw new SDKError(code, message);
};
const io = (e) => (e instanceof SDKError ? e : new SDKError("EIO", "Network backend failed"));
const int = (n, min, max) =>
  Number.isSafeInteger(n) && n >= min && n <= max
    ? n
    : fail("EINVAL", "Number outside allowed range");
const record = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const check = (fn) => (typeof fn === "function" ? fn : fail("EINVAL", "Expected a function"));
const ignore = (fn) => {
  try {
    fn();
  } catch {
    /* observers cannot interrupt cleanup */
  }
};
const token = (v) => typeof v === "string" && /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,63}$/.test(v);
const hex = (v) => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);
function binary(value, limit, code = "EINVAL") {
  const view =
    value instanceof Uint8Array
      ? value
      : value instanceof ArrayBuffer
        ? new Uint8Array(value)
        : fail(code, "Expected bytes");
  if (view.byteLength > limit) fail("ENOSPC", "Byte limit exceeded");
  return new Uint8Array(view); // Buffer.slice() may alias external memory
}
function parseUrl(text) {
  // A deliberately small, identical grammar on desktop and QuickJS. No URL global or DNS lookup.
  if (typeof text !== "string" || text.length > 2048 || /[^\x21-\x7e]|\\/.test(text))
    fail("EINVAL", "Invalid ASCII URL");
  if (text.includes("#") || !/^(?:https?|wss?):\/\//i.test(text))
    fail("EACCES", "URL not permitted");
  const m = /^(https?|wss?):\/\/([^/?#]+)(\/[^?#]*)?(\?[^#]*)?$/i.exec(text);
  if (!m) fail("EINVAL", "Expected explicit absolute URL");
  if (m[2].includes("@")) fail("EACCES", "Credentials in URL refused");
  const hostPort = /^([a-z0-9.-]+)(?::([1-9][0-9]{0,4}))?$/i.exec(m[2]);
  if (!hostPort) fail("EINVAL", "Expected ASCII DNS host or canonical IPv4 address");
  const scheme = m[1].toLowerCase(),
    host = hostPort[1].toLowerCase(),
    labels = host.split("."),
    port = Number(hostPort[2] || 0);
  if (
    port > 65535 ||
    host.length > 253 ||
    !labels.every((l) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l))
  )
    fail("EINVAL", "Invalid host or port");
  if (
    /^(?:[0-9]+|0x[0-9a-f]*)$/i.test(labels[labels.length - 1]) &&
    !(
      labels.length === 4 &&
      labels.every((l) => /^(?:0|[1-9][0-9]{0,2})$/.test(l) && Number(l) <= 255)
    )
  )
    fail("EINVAL", "Noncanonical numeric host");
  const origin = `${scheme}://${host}${port && port !== (scheme.endsWith("s") ? 443 : 80) ? `:${port}` : ""}`,
    pathname = m[3] || "/",
    suffix = pathname + (m[4] || "");
  if (
    !/^[a-z0-9/%?._~!$&'()*+,;=:@-]*$/i.test(suffix) ||
    /%(?![0-9a-f]{2})|%(?:0[0-9a-f]|1[0-9a-f]|7f|5c)/i.test(suffix)
  )
    fail("EINVAL", "Invalid URL path or query");
  return { protocol: scheme + ":", origin, pathname, href: origin + suffix };
}
function headerMap(input, outgoing = true) {
  if (input === undefined) return Object.create(null);
  if (!record(input) || Object.keys(input).length > 64) fail("EINVAL", "Invalid headers");
  const result = Object.create(null);
  for (const [key, value] of Object.entries(input)) {
    const name = key.toLowerCase();
    if (
      name.length > 128 ||
      !/^[!#$%&'*+.^_`|~0-9a-z-]+$/.test(name) ||
      typeof value !== "string" ||
      value.length > 4096 ||
      /[\x00-\x1f\x7f]/.test(value) ||
      name in result
    )
      fail("EINVAL", "Invalid header");
    if (
      outgoing &&
      /^(?:host|connection|transfer-encoding|content-length|upgrade|forwarded|proxy-.*|x-forwarded-.*|cookie|set-cookie)$/.test(
        name,
      )
    )
      fail("EACCES", "Restricted header");
    result[name] = value;
  }
  return result;
}

// Local cancellation works even on hosts without DOM AbortController. Backend may also subscribe.
function controller() {
  let reason;
  const listeners = new Set();
  const signal = Object.freeze({
    get aborted() {
      return !!reason;
    },
    get reason() {
      return reason;
    },
    subscribe(fn) {
      check(fn);
      if (reason) fn(reason);
      else listeners.add(fn);
      return () => listeners.delete(fn);
    },
  });
  return {
    signal,
    stop(e) {
      if (reason) return;
      reason = e;
      for (const fn of [...listeners]) ignore(() => fn(e));
      listeners.clear();
    },
  };
}
function run(parent, timeoutMs, fn, late) {
  if (parent.aborted) return Promise.reject(parent.reason);
  const op = controller();
  return new Promise((resolve, reject) => {
    let done = false;
    const timer = setTimeout(
      () => stop(new SDKError("ETIMEDOUT", "Operation timed out")),
      timeoutMs,
    );
    const off = parent.subscribe(stop);
    function settle(cb, value) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      off();
      cb(value);
    }
    function stop(e) {
      settle(reject, e);
      op.stop(e);
    }
    try {
      Promise.resolve(fn(op.signal)).then(
        (v) => {
          if (done && late) ignore(() => late(v));
          else settle(resolve, v);
        },
        (e) => settle(reject, io(e)),
      );
    } catch (e) {
      settle(reject, io(e));
    }
  });
}

/** Falcon framework request (not the unrelated Bashi `http` module). No global lookup. */
export function createFalconTransport(http, options = {}) {
  if (!record(options) || ![undefined, "milliseconds", "seconds"].includes(options.timeoutUnit))
    fail("EINVAL", "Invalid Falcon HTTP options");
  if (options.redirectsDisabled !== true || typeof http?.request !== "function")
    return Object.freeze({});
  const { timeoutUnit } = options;
  return Object.freeze({
    range: options.range === true,
    async request({ url, method, headers, body, timeoutMs, maxBytes }) {
      const q = { url, method, headers: { ...headers } };
      if (timeoutUnit)
        q.timeout = timeoutUnit === "seconds" ? Math.ceil(timeoutMs / 1000) : timeoutMs;
      if (body !== undefined)
        q.data = body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength);
      const r = await http.request(q);
      if (!record(r) || r.error) fail("EIO", "Falcon HTTP failed");
      const { statusCode, status: nativeStatus } = r;
      if (statusCode !== undefined && nativeStatus !== undefined && statusCode !== nativeStatus)
        fail("EINTEGRITY", "Conflicting HTTP status");
      const status = statusCode === undefined ? nativeStatus : statusCode;
      if (!Number.isInteger(status) || status < 100 || status > 599)
        fail("EIO", "Falcon HTTP failed");
      let data = statusCode === undefined ? r.body : r.data;
      // Preserve the prior bridge body fallback when only data is absent.
      if (statusCode !== undefined && data === undefined) data = r.body;
      if (typeof data === "string") {
        if (data.length > maxBytes) fail("ENOSPC", "Response exceeds byte limit");
        const s = encodeURIComponent(data),
          out = [];
        for (let i = 0; i < s.length; i++) {
          if (out.length === maxBytes) fail("ENOSPC", "Response exceeds byte limit");
          if (s[i] === "%") {
            out.push(parseInt(s.slice(i + 1, i + 3), 16));
            i += 2;
          } else out.push(s.charCodeAt(i));
        }
        data = new Uint8Array(out);
      } else if (!(data instanceof Uint8Array || data instanceof ArrayBuffer))
        fail("ENOTSUP", "Falcon response is not bytes or UTF-8 text");
      return { status, headers: r.headers, body: data };
    },
  });
}

/** Bind an already app-isolated SDK data volume. No I/O until saveDownload. */
export function createDataDownloadStore(appId, data) {
  if (!token(appId)) fail("EINVAL", "Invalid download store owner");
  if (
    !["createTempFile", "readFile", "mkdir", "promoteTemp", "rm"].every(
      (k) => typeof data?.[k] === "function" && data.supports?.(k) === true,
    )
  )
    fail("ENOTSUP", "Private data volume unavailable");
  return Object.freeze({
    async createTemp(q) {
      if (q.appId !== appId || !hex(q.sha256))
        fail("EACCES", "Wrong download store owner or missing proof");
      const tmp = await data.createTempFile(q.bytes),
        proof = { algorithm: "sha256", digest: q.sha256 };
      return {
        read: () => data.readFile(tmp),
        discard: () => data.rm(tmp, { force: true }),
        async promote(name) {
          if (!token(name) || name.endsWith(".")) fail("EACCES", "Invalid private filename");
          await data.mkdir("data", { recursive: true });
          await data.promoteTemp(tmp, `data/${name}`, proof);
        },
      };
    },
  });
}

export function createNetwork(options = {}) {
  if (!record(options)) fail("EINVAL", "Invalid network configuration");
  const { appId, transport = {}, headersFor, authorizeUpload, networkState, sha256 } = options;
  const origins = options.allowedOrigins ?? [];
  if (
    (appId !== undefined && !token(appId)) ||
    !Array.isArray(origins) ||
    origins.length > 64 ||
    (origins.length && !appId)
  )
    fail("EINVAL", "Invalid application scope");
  for (const hook of [headersFor, authorizeUpload, sha256]) if (hook !== undefined) check(hook);
  if (!record(transport)) fail("EINVAL", "Invalid transport");
  const allowed = new Set(
    origins.map((s) => {
      const u = parseUrl(s);
      if (u.pathname !== "/" || s.includes("?") || s.includes("*"))
        fail("EINVAL", "Expected an exact origin");
      return u.origin;
    }),
  );
  const root = controller(),
    sockets = new Set(),
    observers = new Set();
  const maxBytes = int(options.maxBytes ?? 1024 * 1024, 1, 16 * 1024 * 1024);
  const timeout = (ms) => int(ms ?? 10000, 1, 120000);
  function live() {
    if (root.signal.aborted) throw root.signal.reason;
  }
  function url(s, kind = "http") {
    const u = parseUrl(s);
    if (!allowed.has(u.origin) || !u.protocol.startsWith(kind))
      fail("EACCES", "Outside application network scope");
    return u.href;
  }
  function headers(s, custom) {
    const requestHeaders = headerMap(custom);
    let defaults;
    try {
      defaults = headersFor ? headerMap(headersFor(parseUrl(s).origin)) : {};
    } catch (e) {
      throw io(e);
    }
    return Object.assign(requestHeaders, defaults); // host credential policy wins
  }
  async function grant(kind, destination, size, purpose, signal, ms) {
    if (
      typeof authorizeUpload !== "function" ||
      typeof purpose !== "string" ||
      !purpose.trim() ||
      purpose.length > 160
    )
      fail("EACCES", "Explicit upload consent required");
    const ok = await run(signal, ms, () =>
      authorizeUpload(Object.freeze({ appId, url: destination, kind, size, purpose })),
    );
    if (ok !== true) fail("EACCES", "Upload not authorized");
  }
  async function digest(data) {
    if (sha256) {
      const value = await sha256(new Uint8Array(data));
      if (!hex(value)) fail("EIO", "Invalid digest backend result");
      return value;
    }
    return hashBytes(data, "sha256");
  }
  let online = null,
    unsubscribe;
  function ready() {
    live();
    if (online === false) fail("EBUSY", "Network is offline");
  }
  async function exchange(q, parent, limit = maxBytes) {
    ready();
    if (typeof transport.request !== "function") fail("ENOTSUP", "HTTP unavailable");
    const r = await run(parent, q.timeoutMs, (signal) =>
      transport.request({ ...q, signal, redirect: "error", maxBytes: limit }),
    );
    if (
      !record(r) ||
      (r.status !== null && (!Number.isInteger(r.status) || r.status < 100 || r.status > 599))
    )
      fail("EIO", "Invalid HTTP response");
    if (r.status >= 300 && r.status < 400) fail("EACCES", "Redirect refused");
    return {
      status: r.status,
      headers: headerMap(r.headers, false),
      body: binary(r.body, limit, "EIO"),
    };
  }
  const transientStatus = (status) => [408, 429, 500, 502, 503, 504].includes(status);
  async function request(q) {
    ready();
    if (!record(q)) fail("EINVAL", "Invalid request");
    const destination = url(q.url),
      method = q.method ?? "GET",
      ms = timeout(q.timeoutMs),
      retries = int(q.retries ?? 0, 0, 3);
    if (!["GET", "POST"].includes(method)) fail("ENOTSUP", "Unsupported method");
    if ((method === "GET" && q.body !== undefined) || (method === "POST" && retries))
      fail("EINVAL", "Invalid request replay/body");
    const body = q.body === undefined ? undefined : binary(q.body, maxBytes),
      custom = headerMap(q.headers);
    if (method === "POST")
      await grant("request", destination, body?.length ?? 0, q.purpose, root.signal, ms);
    for (let i = 0; ; i++) {
      try {
        const r = await exchange(
          { url: destination, method, headers: headers(destination, custom), body, timeoutMs: ms },
          root.signal,
        );
        if (!transientStatus(r.status) || i === retries) return r;
      } catch (e) {
        if (i === retries || !["EIO", "ETIMEDOUT"].includes(e.code)) throw e;
      }
    }
  }
  async function connectWebSocket(q) {
    ready();
    if (!record(q)) fail("EINVAL", "Invalid socket options");
    const destination = url(q.url, "ws"),
      ms = timeout(q.timeoutMs),
      onMessage = q.onMessage,
      onClose = q.onClose;
    if (onMessage !== undefined) check(onMessage);
    if (onClose !== undefined) check(onClose);
    if (typeof transport.openSocket !== "function") fail("ENOTSUP", "WebSocket unavailable");
    if (sockets.size >= 8) fail("ENOSPC", "Socket limit reached");
    let raw,
      closed = false;
    const local = controller();
    function end(notify = true) {
      if (closed) return;
      closed = true;
      sockets.delete(end);
      local.stop(new SDKError("ECLOSED", "Socket closed"));
      if (raw) ignore(() => raw.close());
      if (notify && onClose) ignore(onClose);
    }
    sockets.add(end);
    try {
      raw = await run(
        local.signal,
        ms,
        (signal) =>
          transport.openSocket({
            url: destination,
            signal,
            redirect: "error",
            maxBytes,
            onMessage(value) {
              if (!closed && onMessage) {
                let b;
                try {
                  b = binary(value, maxBytes, "EIO");
                } catch {
                  end();
                  return;
                }
                ignore(() => onMessage(b));
              }
            },
            onClose: end,
          }),
        (late) => late?.close(),
      );
      if (!raw || typeof raw.send !== "function" || typeof raw.close !== "function")
        fail("EIO", "Invalid socket backend");
      if (closed) {
        ignore(() => raw.close());
        fail("ECLOSED", "Socket closed");
      }
      return Object.freeze({
        async send(data, purpose) {
          ready();
          if (closed) fail("ECLOSED", "Socket closed");
          const b = binary(data, maxBytes);
          await grant("websocket", destination, b.length, purpose, local.signal, ms);
          await run(local.signal, ms, () => raw.send(b));
        },
        close: end,
      });
    } catch (e) {
      end(false);
      throw io(e);
    }
  }
  const ctx = {
    options,
    appId,
    transport,
    root,
    live,
    url,
    headers,
    maxBytes,
    int,
    token,
    hex,
    binary,
    record,
    check,
    ignore,
    fail,
    io,
    run,
    controller,
    timeout,
    grant,
    digest,
    exchange,
    transientStatus,
    isOnline: () => online !== false,
  };
  const transfers = makeTransfers(ctx),
    updates = makeUpdates(ctx, transfers.download);
  if (networkState !== undefined) {
    if (
      typeof networkState?.isOnline !== "function" ||
      typeof networkState.subscribe !== "function"
    )
      fail("EINVAL", "Invalid network state source");
    try {
      online = networkState.isOnline();
      if (typeof online !== "boolean") fail("EIO", "Invalid network state");
      unsubscribe = networkState.subscribe((value) => {
        if (root.signal.aborted || typeof value !== "boolean" || online === value) return;
        online = value;
        transfers.pump();
        for (const fn of [...observers]) ignore(() => fn(value));
      });
      check(unsubscribe);
    } catch (e) {
      throw io(e);
    }
  }
  const httpScope = [...allowed].some((o) => /^https?:/.test(o)),
    wsScope = [...allowed].some((o) => /^wss?:/.test(o));
  function supports(name) {
    if (root.signal.aborted) return false;
    const http = httpScope && typeof transport.request === "function",
      get = http && transport.httpStatus !== false,
      update = get && updates.configured;
    switch (name) {
      case "request":
        return http;
      case "download":
        return get;
      case "download.range":
        return get && transport.range === true;
      case "saveDownload":
        return get && typeof options.downloadStore?.createTemp === "function";
      case "upload":
        return httpScope && typeof transport.uploadChunk === "function" && !!authorizeUpload;
      case "connectWebSocket":
        return wsScope && typeof transport.openSocket === "function";
      case "onNetworkChange":
        return !!unsubscribe;
      case "checkUpdate":
      case "stageUpdate":
      case "activateUpdate":
      case "rollbackUpdate":
      case "readAsset":
      case "getInstallHandoff":
        return update;
      default:
        return false;
    }
  }
  return Object.freeze({
    supports,
    request,
    connectWebSocket,
    download: transfers.download,
    upload: transfers.upload,
    saveDownload: transfers.saveDownload,
    checkUpdate: updates.checkUpdate,
    stageUpdate: updates.stageUpdate,
    activateUpdate: updates.activateUpdate,
    rollbackUpdate: updates.rollbackUpdate,
    readAsset: updates.readAsset,
    getInstallHandoff: updates.getInstallHandoff,
    onNetworkChange(fn) {
      live();
      check(fn);
      if (!unsubscribe) fail("ENOTSUP", "Network state source unavailable");
      observers.add(fn);
      return () => observers.delete(fn);
    },
    close() {
      if (root.signal.aborted) return;
      root.stop(new SDKError("ECLOSED", "Network closed"));
      transfers.close();
      updates.close();
      for (const end of [...sockets]) end();
      if (unsubscribe) ignore(unsubscribe);
      observers.clear();
    },
  });
}
