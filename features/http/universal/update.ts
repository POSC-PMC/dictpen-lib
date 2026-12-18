// @ts-nocheck
import { SDKError } from "../../core/universal/errors.js";

// Data-only, per-instance slots. There is no installer, code loader, patch interpreter or filesystem.
export function makeUpdates(c, download) {
  const { fail, options } = c;
  const manifestUrl = options.manifestUrl === undefined ? null : https(options.manifestUrl);
  const pins = options.manifestPins ?? [],
    verify = options.verifyManifest;
  if (!Array.isArray(pins) || pins.length > 64 || !pins.every(c.hex))
    fail("EINVAL", "Invalid manifest pins");
  const pinned = new Set(pins);
  if (verify !== undefined) c.check(verify);
  const configured = !!manifestUrl && (!!verify || pinned.size > 0);
  const checks = new WeakMap();
  let staged = null,
    active = null,
    previous = null,
    busy = false;
  function https(value) {
    const u = c.url(value);
    if (!u.startsWith("https://")) fail("EACCES", "Updates require HTTPS");
    return u;
  }
  function shape(v, keys) {
    if (!c.record(v) || Object.keys(v).some((k) => !keys.includes(k)))
      fail("EINVAL", "Invalid manifest schema");
  }
  function version(v) {
    if (!c.token(v)) fail("EINVAL", "Invalid version label");
    return v;
  }
  function path(v) {
    if (
      typeof v !== "string" ||
      v.length > 200 ||
      !/^assets\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(?:txt|json|png|jpe?g|webp|gif)$/.test(v)
    )
      fail("EACCES", "Expected a passive application asset name");
    return v;
  }
  function hash(v) {
    if (!c.hex(v)) fail("EINVAL", "Invalid expected SHA-256");
    return v;
  }
  function parse(raw, installed) {
    let m;
    // Bounded 64 KiB. Decode exact UTF-8 without assuming a DOM TextDecoder in QuickJS.
    try {
      const encoded = Array.from(raw, (b) => "%" + b.toString(16).padStart(2, "0")).join("");
      m = JSON.parse(decodeURIComponent(encoded));
    } catch {
      fail("EINVAL", "Malformed UTF-8 JSON manifest");
    }
    shape(m, ["format", "appId", "version", "assets", "releases"]);
    if (m.format !== 1) fail("EINVAL", "Unsupported manifest format");
    if (m.appId !== c.appId) fail("EACCES", "Manifest belongs to another application");
    const label = version(m.version),
      assets = [],
      seen = new Set();
    let total = 0;
    if (!Array.isArray(m.assets) || m.assets.length > 128) fail("EINVAL", "Invalid asset list");
    for (const a of m.assets) {
      shape(a, ["path", "url", "size", "sha256"]);
      const name = path(a.path);
      if (seen.has(name)) fail("EINVAL", "Duplicate asset");
      seen.add(name);
      const size = c.int(a.size, 0, c.maxBytes);
      total += size;
      if (total > c.maxBytes) fail("ENOSPC", "Asset set exceeds byte limit");
      assets.push({ path: name, url: https(a.url), size, sha256: hash(a.sha256) });
    }
    const releases = {};
    if (m.releases !== undefined) {
      shape(m.releases, ["app", "sdk"]);
      for (const [kind, r] of Object.entries(m.releases)) {
        shape(r, ["version", "url", "sha256"]);
        const v = version(r.version),
          current = installed[`${kind}Version`];
        releases[kind] = Object.freeze({
          appId: c.appId,
          kind,
          version: v,
          url: https(r.url),
          sha256: hash(r.sha256),
          differs: current === undefined ? null : current !== v,
        });
      }
    }
    for (const a of assets) {
      const resourcePath = a.url.split("?")[0];
      if (
        /\.(?:amr|apk|exe|dll|so|wasm|bin|js|mjs|cjs|sh|patch|zip|tar|gz)$/i.test(resourcePath) ||
        Object.values(releases).some((r) => r.url === a.url || r.sha256 === a.sha256)
      )
        fail("EACCES", "Executable or release package cannot be an asset");
    }
    return { label, assets, releases: Object.freeze(releases) };
  }
  async function checkUpdate(installed = {}) {
    c.live();
    if (!configured || c.transport.httpStatus === false)
      fail("ENOTSUP", "Trusted manifest discovery unavailable");
    shape(installed, ["appVersion", "sdkVersion"]);
    installed = { ...installed };
    for (const v of Object.values(installed)) version(v);
    const ms = c.timeout(),
      signal = c.root.signal;
    const r = await c.exchange(
      { url: manifestUrl, method: "GET", headers: c.headers(manifestUrl), timeoutMs: ms },
      signal,
      Math.min(c.maxBytes, 65536),
    );
    if (r.status === null) fail("ENOTSUP", "Manifest requires HTTP status");
    if (r.status !== 200) fail("EIO", "Manifest HTTP failure");
    // Authenticate exact bytes before JSON parsing. The network never supplies the trusted digest/key.
    const digest = await c.run(signal, ms, () => c.digest(r.body));
    if (
      !pinned.has(digest) &&
      !(
        verify &&
        (await c.run(signal, ms, () =>
          verify(new Uint8Array(r.body), Object.freeze({ appId: c.appId, url: manifestUrl })),
        )) === true
      )
    )
      fail("EINTEGRITY", "Manifest authentication failed");
    c.live();
    const parsed = parse(r.body, installed),
      info = Object.freeze({
        appId: c.appId,
        version: parsed.label,
        resourceChanged: active?.version !== parsed.label,
        releases: parsed.releases,
      });
    checks.set(info, { ...parsed, digest });
    return info;
  }
  function checked(info) {
    c.live();
    if (!checks.has(info)) fail("EACCES", "Expected own authenticated manifest handle");
    return checks.get(info);
  }
  function idle() {
    c.live();
    if (busy) fail("EBUSY", "Resource staging in progress");
  }
  async function stageUpdate(info) {
    const m = checked(info);
    idle();
    for (const slot of [active, previous, staged])
      if (slot?.version === m.label && slot.digest !== m.digest)
        fail("EINTEGRITY", "Version label already bound to different manifest");
    if (active?.digest === m.digest || staged?.digest === m.digest) return m.label;
    busy = true;
    try {
      const reuse = new Map(),
        content = new Map();
      for (const slot of [active, previous, staged])
        if (slot) for (const item of slot.content.values()) reuse.set(item.sha256, item);
      for (const a of m.assets) {
        c.live();
        let item = reuse.get(a.sha256);
        if (item && item.bytes.length !== a.size) fail("EINTEGRITY", "Conflicting resource sizes");
        if (!item) {
          item = {
            sha256: a.sha256,
            bytes: await download({ url: a.url, size: a.size, sha256: a.sha256, retries: 1 })
              .result,
          };
          reuse.set(a.sha256, item);
        }
        content.set(a.path, item);
      }
      c.live();
      staged = { version: m.label, digest: m.digest, content };
      return m.label;
    } finally {
      busy = false;
    }
  }
  function activateUpdate(label) {
    idle();
    version(label);
    if (active?.version === label) return label;
    if (staged?.version !== label) fail("EINVAL", "No such staged version");
    previous = active;
    active = staged;
    staged = null;
    return label;
  }
  function rollbackUpdate() {
    idle();
    if (!previous) fail("EINVAL", "No previous private resource version");
    active = previous;
    previous = null;
    staged = null;
    return active.version;
  }
  function readAsset(name) {
    c.live();
    const item = active?.content.get(path(name));
    if (!active) path(name);
    return item ? new Uint8Array(item.bytes) : null;
  }
  function getInstallHandoff(info, kind) {
    const m = checked(info);
    if (kind !== "app" && kind !== "sdk") fail("EINVAL", "Invalid release kind");
    if (!m.releases[kind]) throw new SDKError("ENOTSUP", "No official release handoff");
    return m.releases[kind];
  }
  return {
    configured,
    checkUpdate,
    stageUpdate,
    activateUpdate,
    rollbackUpdate,
    readAsset,
    getInstallHandoff,
    close() {
      active = previous = staged = null;
    },
  };
}
