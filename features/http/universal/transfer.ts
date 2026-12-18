// @ts-nocheck
import { SDKError } from "../../core/universal/errors.js";

// Private scheduler, one acknowledged chunk per dispatch; task handles are scoped to this instance.
export function makeTransfers(c) {
  const { int, fail, maxBytes, transport, options } = c;
  const capacity = int(options.maxTasks ?? 8, 1, 64),
    concurrency = int(options.concurrency ?? 1, 1, 8);
  const jobs = new Set(),
    proofs = new WeakMap(),
    store = options.downloadStore;
  if (store !== undefined && typeof store?.createTemp !== "function")
    fail("EINVAL", "Invalid application download store");
  let running = 0,
    scheduled = false;
  function pump() {
    if (scheduled || c.root.signal.aborted || !c.isOnline()) return;
    scheduled = true;
    Promise.resolve().then(() => {
      scheduled = false;
      if (!c.root.signal.aborted && c.isOnline()) {
        // Set iteration is FIFO; equality never moves a later job before an earlier one.
        while (running < concurrency) {
          let next;
          for (const j of jobs)
            if (j.state === "queued" && (!next || j.priority > next.priority)) next = j;
          if (!next) break;
          next.state = "running";
          running++;
          dispatch(next);
        }
      }
    });
  }
  function finish(j, error, value) {
    if (!jobs.delete(j)) return;
    clearTimeout(j.timer);
    j.listeners.clear();
    j.state = error ? (error.code === "ECANCELLED" ? "cancelled" : "failed") : "completed";
    if (error) {
      j.ctl.stop(error);
      j.reject(error);
    } else j.resolve(value);
    // Release input/temp bytes even if the application retains a completed or cancelled handle.
    j.step = null;
    pump();
  }
  async function dispatch(j) {
    try {
      const out = await j.step(j);
      if (jobs.has(j) && out !== undefined) finish(j, null, out);
    } catch (e) {
      const error = c.io(e);
      if (
        jobs.has(j) &&
        !(
          j.left > 0 &&
          !error.permanent &&
          (error.code === "EIO" ||
            error.code === "ETIMEDOUT" ||
            (j.kind === "download" && error.code === "EINTEGRITY"))
        )
      )
        finish(j, error);
      else if (jobs.has(j)) j.left--;
    } finally {
      running--;
      if (jobs.has(j)) j.state = j.state === "pausing" ? "paused" : "queued";
      pump();
    }
  }
  function validate(q) {
    c.live();
    if (!c.record(q)) fail("EINVAL", "Invalid task options");
    if (jobs.size >= capacity) fail("ENOSPC", "Transfer queue full");
    return {
      destination: c.url(q.url),
      priority: int(q.priority ?? 0, -100, 100),
      ttl: int(q.ttlMs ?? 300000, 1, 86400000),
      left: int(q.retries ?? 0, 0, 3),
      ms: c.timeout(q.timeoutMs),
    };
  }
  function enqueue(kind, config, size, step) {
    let resolve, reject;
    const result = new Promise((yes, no) => {
      resolve = yes;
      reject = no;
    });
    const j = {
      ...config,
      kind,
      size,
      step,
      resolve,
      reject,
      state: "queued",
      offset: 0,
      ctl: c.controller(),
      listeners: new Set(),
    };
    j.timer = setTimeout(
      () => finish(j, new SDKError("ETIMEDOUT", "Transfer lifetime expired")),
      j.ttl,
    );
    jobs.add(j);
    pump();
    return Object.freeze({
      result,
      get state() {
        return j.state;
      },
      cancel() {
        finish(j, new SDKError("ECANCELLED", "Transfer cancelled"));
      },
      pause() {
        if (j.state === "queued") j.state = "paused";
        else if (j.state === "running") j.state = "pausing";
      },
      resume() {
        if (j.state === "paused") {
          j.state = "queued";
          pump();
        } else if (j.state === "pausing") j.state = "running";
      },
      onProgress(fn) {
        c.check(fn);
        if (jobs.has(j)) j.listeners.add(fn);
        return () => j.listeners.delete(fn);
      },
    });
  }
  function progress(j, offset) {
    j.offset = offset;
    const event = Object.freeze({ transferred: offset, total: j.size });
    for (const fn of [...j.listeners]) {
      if (j.ctl.signal.aborted) break;
      c.ignore(() => fn(event));
    }
  }
  function httpOK(r, expected) {
    if (r.status === null) fail("ENOTSUP", "Transfer requires HTTP status metadata");
    if (r.status === expected) return;
    if (r.status >= 200 && r.status < 300) fail("EINTEGRITY", "Unexpected transfer framing");
    const e = new SDKError("EIO", "Download HTTP failure");
    e.permanent = !c.transientStatus(r.status);
    throw e;
  }
  function download(q) {
    const config = validate(q),
      size = int(q.size, 0, maxBytes),
      sha = q.sha256,
      chunk = int(q.chunkSize ?? Math.max(1, size), 1, maxBytes);
    if (!c.hex(sha)) fail("EINVAL", "Expected SHA-256");
    const partial = chunk < size;
    let temp;
    const task = enqueue("download", config, size, async (j) => {
      const signal = j.ctl.signal;
      if (
        transport.httpStatus === false ||
        typeof transport.request !== "function" ||
        (partial && transport.range !== true)
      )
        fail("ENOTSUP", "Download capabilities unavailable");
      if (!temp) temp = new Uint8Array(size);
      const start = j.offset,
        end = Math.min(start + chunk, size),
        headers = c.headers(config.destination);
      if (partial) headers.range = `bytes=${start}-${end - 1}`;
      const r = await c.exchange(
        { url: config.destination, method: "GET", headers, timeoutMs: j.ms },
        signal,
        maxBytes,
      );
      httpOK(r, partial ? 206 : 200);
      if (
        (partial && r.headers["content-range"] !== `bytes ${start}-${end - 1}/${size}`) ||
        r.body.length !== end - start
      )
        fail("EINTEGRITY", "Invalid chunk offset or byte count");
      temp.set(r.body, start);
      if (end === size) {
        const sum = await c.run(signal, j.ms, () => c.digest(temp));
        if (sum !== sha) {
          progress(j, 0);
          fail("EINTEGRITY", "Download digest mismatch");
        }
        progress(j, end);
        return temp;
      }
      progress(j, end);
    });
    proofs.set(task, { sha, size });
    return task;
  }
  function upload(q) {
    const config = validate(q),
      data = c.binary(q.data, maxBytes),
      size = data.length,
      chunk = int(q.chunkSize ?? Math.max(1, size), 1, maxBytes);
    const { uploadId, purpose } = q;
    if (!c.token(uploadId)) fail("EINVAL", "Invalid upload session ID");
    for (const j of jobs)
      if (j.key === `${config.destination}\n${uploadId}`)
        fail("EBUSY", "Upload session already active");
    let approved = false,
      sum;
    return enqueue(
      "upload",
      { ...config, key: `${config.destination}\n${uploadId}` },
      size,
      async (j) => {
        const signal = j.ctl.signal;
        if (!approved) {
          await c.grant("upload", config.destination, size, purpose, signal, j.ms);
          approved = true;
        }
        if (typeof transport.uploadChunk !== "function")
          fail("ENOTSUP", "Idempotent upload backend unavailable");
        if (!sum) sum = await c.run(signal, j.ms, () => c.digest(data));
        const offset = j.offset,
          end = Math.min(size, offset + chunk);
        const ack = await c.run(signal, j.ms, (s) =>
          transport.uploadChunk({
            appId: c.appId,
            url: config.destination,
            headers: c.headers(config.destination),
            uploadId,
            offset,
            size,
            sha256: sum,
            body: data.slice(offset, end),
            signal: s,
            redirect: "error",
            timeoutMs: j.ms,
          }),
        );
        if (ack?.offset !== end) fail("EINTEGRITY", "Upload offset not acknowledged");
        if (end === size) {
          const receipt = ack.receipt;
          if (
            !receipt ||
            receipt.size !== size ||
            receipt.sha256 !== sum ||
            !safeRelative(receipt.path)
          )
            fail("EINTEGRITY", "Invalid upload receipt");
          progress(j, end);
          return Object.freeze({ path: receipt.path, size, sha256: sum });
        }
        if (ack.receipt !== undefined) fail("EINTEGRITY", "Premature upload receipt");
        progress(j, end);
      },
    );
  }
  function safeRelative(name) {
    return (
      typeof name === "string" &&
      name.length <= 240 &&
      name
        .split("/")
        .every((s) => /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,63}$/.test(s) && !s.endsWith("."))
    );
  }
  function discard(t) {
    try {
      Promise.resolve(t?.discard()).catch(() => {});
    } catch {
      /* best effort private tmp cleanup */
    }
  }
  async function saveDownload(task, name) {
    c.live();
    if (!proofs.has(task)) fail("EACCES", "Expected own download handle");
    if (!safeRelative(name) || name.includes("/"))
      fail("EACCES", "Expected a single application data filename");
    if (!store) fail("ENOTSUP", "Private data store unavailable");
    const proof = proofs.get(task),
      data = c.binary(await task.result, maxBytes);
    c.live();
    // Real files are optional and always host-owned. No path from the peer reaches the store.
    const temp = await c.run(
      c.root.signal,
      c.timeout(),
      () => store.createTemp({ appId: c.appId, bytes: data, sha256: proof.sha }),
      discard,
    );
    try {
      if (!temp || !["read", "promote", "discard"].every((k) => typeof temp[k] === "function"))
        fail("EIO", "Invalid private temporary file");
      const staged = c.binary(
        await c.run(c.root.signal, c.timeout(), () => temp.read()),
        maxBytes,
        "EIO",
      );
      if (
        staged.length !== proof.size ||
        (await c.run(c.root.signal, c.timeout(), () => c.digest(staged))) !== proof.sha
      )
        fail("EINTEGRITY", "Staged bytes failed verification");
      c.live();
      await temp.promote(name);
      return name; // non-cancellable atomic, exclusive tmp -> data commit
    } catch (e) {
      discard(temp);
      throw c.io(e);
    }
  }
  return {
    pump,
    download,
    upload,
    saveDownload,
    close() {
      for (const j of [...jobs]) finish(j, c.root.signal.reason);
    },
  };
}
