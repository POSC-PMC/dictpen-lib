// @ts-nocheck
import { createCore } from "../../core/universal/core.js";
import { SDKError, ERROR_CODES } from "../../core/universal/errors.js";

function invalid(message) {
  throw new SDKError("EINVAL", message);
}
function limit(value, fallback, max) {
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || value < 1 || value > max) invalid("Invalid sampling limit");
  return value;
}
function errorCode(err) {
  return err instanceof SDKError && ERROR_CODES.indexOf(err.code) !== -1 ? err.code : "EIO";
}
function defaultClock() {
  if (typeof setTimeout !== "function" || typeof clearTimeout !== "function") {
    throw new SDKError("ENOTSUP", "Supply an asynchronous timer adapter");
  }
  return {
    now: Date.now,
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
  };
}

// Instrument actual SDK -> storage calls, including failed attempts. Do not
// patch the page SDK or give the probe access to an application's staged keys.
function isolatedKV(storage, counts) {
  const host = {};
  if (storage && typeof storage.getStorage === "function") {
    host.getStorage = (args) => {
      counts.reads++;
      return storage.getStorage(args);
    };
  }
  if (storage && typeof storage.setStorage === "function") {
    host.setStorage = (args) => {
      counts.writes++;
      return storage.setStorage(args);
    };
  }
  return createCore({ falcon: { jsapi: { storage: host } } }).kv;
}

export function createBenchmark({ clock = defaultClock(), storage } = {}) {
  if (!clock || ["now", "setTimeout", "clearTimeout"].some((k) => typeof clock[k] !== "function")) {
    invalid("Expected a clock and asynchronous one-shot timers");
  }
  let active = false,
    commitInFlight = false;

  function startRun(mode, commit, options = {}) {
    if (active || commitInFlight)
      throw new SDKError("EBUSY", "Previous benchmark or commit still active");
    if (!options || typeof options !== "object") invalid("Expected sampling options");
    const requestedSamples = limit(options.samples, mode === "commit" ? 1 : 40, 512);
    const intervalMs = limit(options.intervalMs, 16, 60000);
    const timeoutMs = limit(options.timeoutMs, 10000, 600000);
    const rawMs = [],
      storageCalls = { reads: 0, writes: 0 };
    const kv = isolatedKV(storage, storageCalls);
    let stagedUpdates = 0,
      commitCalls = 0,
      skippedBusy = 0;
    let ended = false,
      tickTimer = null,
      watchdog = null,
      startTime,
      lastNow,
      boundary;
    let resolveDone;
    const done = new Promise((resolve) => {
      resolveDone = resolve;
    });
    active = true;

    function finish(status, code) {
      if (ended) return;
      ended = true;
      active = false;
      for (const id of [tickTimer, watchdog]) {
        if (id !== null) {
          try {
            clock.clearTimeout(id);
          } catch (_) {
            status = "failed";
            code = "EIO";
          }
        }
      }
      // Sort only after stopping the probe; preserve chronological raw data.
      const sorted = rawMs.slice().sort((a, b) => a - b),
        sampleCount = sorted.length;
      const rank = (p) => (sampleCount ? sorted[Math.ceil((p * sampleCount) / 100) - 1] : null);
      resolveDone({
        mode,
        status,
        code,
        requestedSamples,
        intervalMs,
        timeoutMs,
        rawMs,
        sampleCount,
        maxMs: rank(100),
        p50Ms: rank(50),
        p95Ms: rank(95),
        p99Ms: rank(99),
        storageCalls,
        stagedUpdates,
        peakStagedKeys: stagedUpdates ? 1 : 0,
        commitCalls,
        skippedBusy,
      });
    }
    function timeout() {
      finish("timed-out", "ETIMEDOUT");
    }
    function timestamp() {
      if (ended) return null;
      try {
        const t = clock.now();
        if (!Number.isFinite(t) || (lastNow !== undefined && t < lastNow)) throw new Error();
        if (startTime !== undefined && t - startTime >= timeoutMs) {
          timeout();
          return null;
        }
        lastNow = t;
        return t;
      } catch (_) {
        finish("failed", "EIO");
        return null;
      }
    }

    async function submit() {
      commitInFlight = true;
      commitCalls++;
      let open = true,
        write = null,
        failure = null;
      // One idempotent flush permit for this interval. A retained permit cannot
      // flush a later interval or write after timeout/cancellation.
      const permit = {
        flush() {
          if (!open || ended || timestamp() === null)
            return Promise.reject(new SDKError("ECLOSED"));
          if (!write) {
            write = kv.flush();
            // Even if the callback forgets to return its promise, observe this
            // write and hold the lock until the actual SDK flush settles.
            write.catch(() => {});
          }
          return write;
        },
      };
      try {
        await commit(permit);
      } catch (err) {
        failure = errorCode(err);
      }
      open = false;
      try {
        if (write) await write;
      } catch (err) {
        failure = errorCode(err);
      }
      commitInFlight = false;
      if (timestamp() === null) return;
      if (failure) finish("failed", failure);
      else if (rawMs.length === requestedSamples) finish("completed", null);
    }

    // One timer per interval; no catch-up ticks. Arm before doing any work so
    // synchronous stalls are visible but an asynchronous write can't stall the
    // probe just because its promise is pending.
    function tick() {
      tickTimer = null;
      const now = timestamp();
      if (now === null) return;
      if (boundary !== undefined) rawMs.push(now - boundary);
      boundary = now;
      if (rawMs.length === requestedSamples) {
        if (!commitInFlight) finish("completed", null);
        return;
      }
      try {
        tickTimer = clock.setTimeout(tick, intervalMs);
        if (mode === "blank") return;
        if (commitInFlight) {
          skippedBusy++;
          return;
        }
        kv.stage("pensdk.benchmark", String(rawMs.length));
        stagedUpdates++;
        if (commit) submit();
      } catch (err) {
        finish("failed", errorCode(err));
      }
    }

    startTime = timestamp();
    if (!ended) {
      try {
        watchdog = clock.setTimeout(timeout, timeoutMs);
        tickTimer = clock.setTimeout(tick, 0);
      } catch (err) {
        finish("failed", errorCode(err));
      }
    }
    return {
      done,
      cancel() {
        finish("cancelled", "ECANCELLED");
      },
    };
  }

  return {
    start(mode, options) {
      if (mode !== "blank" && mode !== "memory") invalid("Expected blank or memory");
      return startRun(mode, null, options);
    },
    startCommit(callback, options) {
      if (typeof callback !== "function") invalid("Explicit commit callback required");
      return startRun("commit", callback, options);
    },
  };
}
