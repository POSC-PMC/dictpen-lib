import test from "node:test";
import assert from "node:assert/strict";
import { createBenchmark } from "../dist/features/benchmark/universal/benchmark.js";

// Advance one real asynchronous timer boundary at a time, draining promise jobs
// between ticks. Timings and stalls come only from this clock, not host load.
function virtualClock() {
  let time = 0,
    serial = 0;
  const timers = new Map();
  return {
    now() {
      return time;
    },
    setTimeout(fn, ms) {
      timers.set(++serial, { fn, at: time + ms });
      return serial;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    stall(ms) {
      time += ms;
    },
    get pending() {
      return timers.size;
    },
    async step(late = 0) {
      const next = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
      assert.ok(next, "expected a scheduled timer");
      timers.delete(next[0]);
      time = Math.max(time, next[1].at) + late;
      next[1].fn();
      await new Promise((resolve) => setImmediate(resolve));
    },
  };
}
const opts = { samples: 3, intervalMs: 10, timeoutMs: 100 };
const code = (code) => (error) => error.code === code;

// Include enough distinct values for p95, p99 and max to differ. Descending
// samples detect accidental in-place sorting of the raw chronological trace.
test("blank measures actual async gaps in ms and reports nearest-rank tails", async () => {
  const clock = virtualClock(),
    bench = createBenchmark({ clock });
  assert.equal(clock.pending, 0);
  const run = bench.start("blank", { samples: 100, intervalMs: 1, timeoutMs: 6000 });
  await clock.step(); // kickoff: not a sample
  for (let late = 99; late >= 0; late--) await clock.step(late);
  const r = await run.done;
  assert.equal(r.status, "completed");
  assert.equal(r.code, null);
  assert.equal(r.sampleCount, 100);
  assert.equal(r.requestedSamples, 100);
  assert.deepEqual(r.rawMs.slice(0, 3), [100, 99, 98]);
  assert.equal(r.rawMs[99], 1);
  assert.deepEqual([r.maxMs, r.p50Ms, r.p95Ms, r.p99Ms], [100, 50, 95, 99]);
  assert.equal(r.mode, "blank");
  assert.equal(r.intervalMs, 1);
  assert.equal(r.timeoutMs, 6000);
  assert.equal(r.stagedUpdates, 0);
  assert.equal(r.peakStagedKeys, 0);
  assert.deepEqual(r.storageCalls, { reads: 0, writes: 0 });
  assert.equal(clock.pending, 0);
});

test("memory stages one key even at capacity, never touching host storage", async () => {
  const clock = virtualClock();
  const io = [],
    storage = {
      getStorage(k) {
        io.push(k);
      },
      setStorage(v) {
        io.push(v);
      },
    };
  const bench = createBenchmark({ clock, storage });
  const run = bench.start("memory", { ...opts, samples: 512, intervalMs: 1, timeoutMs: 600 });
  for (let i = 0; i <= 512; i++) await clock.step();
  const r = await run.done;
  assert.equal(r.sampleCount, 512);
  assert.equal(r.rawMs.length, 512);
  assert.equal(r.stagedUpdates, 512);
  assert.equal(r.peakStagedKeys, 1);
  assert.equal(r.commitCalls, 0);
  assert.deepEqual(io, []);
  assert.deepEqual(r.storageCalls, { reads: 0, writes: 0 });
});

test("only startCommit can submit; callback uses scoped SDK and real host attempts", async () => {
  const clock = virtualClock(),
    writes = [];
  const storage = {
    setStorage(v) {
      assert.equal(this, storage);
      writes.push(v);
      clock.stall(14);
    },
  };
  const bench = createBenchmark({ clock, storage });
  assert.throws(() => bench.start("commit", opts), code("EINVAL"));
  assert.throws(() => bench.startCommit(null, opts), code("EINVAL"));
  const run = bench.startCommit((kv) => kv.flush(), opts);
  assert.deepEqual(writes, []);
  assert.throws(() => bench.start("memory", opts), code("EBUSY"));
  for (let i = 0; i < 4; i++) await clock.step();
  const r = await run.done;
  assert.equal(r.status, "completed");
  assert.equal(r.commitCalls, 3);
  assert.equal(r.stagedUpdates, 3);
  assert.equal(r.skippedBusy, 0);
  assert.deepEqual(
    writes,
    ["0", "1", "2"].map((data) => ({ key: "pensdk.benchmark", data })),
  );
  assert.deepEqual(r.storageCalls, { reads: 0, writes: 3 });
  assert.deepEqual(r.rawMs, [14, 14, 14]);
  const noop = bench.startCommit(() => {}, { ...opts, samples: 1 });
  await clock.step();
  await clock.step();
  const s = await noop.done;
  assert.equal(s.commitCalls, 1);
  assert.equal(s.storageCalls.writes, 0);
  assert.equal(writes.length, 3);
});

test("slow async writes do not stop the probe or queue more work; timeout returns partial evidence", async () => {
  const clock = virtualClock();
  let release;
  const storage = {
    setStorage() {
      return new Promise((resolve) => {
        release = resolve;
      });
    },
  };
  const bench = createBenchmark({ clock, storage });
  const run = bench.startCommit((kv) => kv.flush(), { ...opts, timeoutMs: 25 });
  await clock.step();
  await clock.step();
  await clock.step();
  await clock.step();
  const r = await run.done;
  assert.equal(r.status, "timed-out");
  assert.equal(r.code, "ETIMEDOUT");
  assert.deepEqual(r.rawMs, [10, 10]);
  assert.equal(r.commitCalls, 1);
  assert.equal(r.skippedBusy, 2);
  assert.equal(r.storageCalls.writes, 1);
  assert.equal(clock.pending, 0);
  // Cannot overlap a host write whose cancellation cannot be guaranteed.
  assert.throws(() => bench.startCommit((kv) => kv.flush(), opts), code("EBUSY"));
  release();
  await new Promise((resolve) => setImmediate(resolve));
  const again = bench.startCommit((kv) => kv.flush(), opts);
  again.cancel();
  assert.equal((await again.done).storageCalls.writes, 0);
  assert.deepEqual(r.rawMs, [10, 10]);
});

test("final interval waits for callback outcome; failed host attempts are counted, not retried", async () => {
  const clock = virtualClock();
  let reject;
  const storage = {
    setStorage() {
      return new Promise((_, no) => {
        reject = no;
      });
    },
  };
  const run = createBenchmark({ clock, storage }).startCommit((kv) => kv.flush(), {
    ...opts,
    samples: 1,
  });
  await clock.step();
  await clock.step();
  reject(Error("host private data"));
  const r = await run.done;
  assert.equal(r.status, "failed");
  assert.equal(r.code, "EIO");
  assert.deepEqual(r.rawMs, [10]);
  assert.equal(r.storageCalls.writes, 1);
  assert.equal(clock.pending, 0);
  assert.ok(!JSON.stringify(r).includes("private"));
});

test("unavailable storage is not a fabricated call; cancellation before kickoff has no effects", async () => {
  const clock = virtualClock(),
    bench = createBenchmark({ clock });
  const cancelled = bench.startCommit(() => assert.fail("cancelled callback ran"), opts);
  cancelled.cancel();
  cancelled.cancel();
  const r = await cancelled.done;
  assert.equal(r.status, "cancelled");
  assert.equal(r.code, "ECANCELLED");
  assert.equal(r.sampleCount, 0);
  assert.deepEqual(r.rawMs, []);
  assert.deepEqual([r.maxMs, r.p50Ms, r.p95Ms, r.p99Ms], [null, null, null, null]);
  assert.equal(r.commitCalls, 0);
  assert.equal(clock.pending, 0);
  const missing = bench.startCommit((kv) => kv.flush(), opts);
  await clock.step();
  const m = await missing.done;
  assert.equal(m.status, "failed");
  assert.equal(m.code, "ENOTSUP");
  assert.equal(m.storageCalls.writes, 0);
});

test("cancelling revokes a delayed callback’s flush without starting a late host write", async () => {
  const clock = virtualClock();
  let resume,
    writes = 0;
  const bench = createBenchmark({
    clock,
    storage: {
      setStorage() {
        writes++;
      },
    },
  });
  const run = bench.startCommit(async (kv) => {
    await new Promise((resolve) => {
      resume = resolve;
    });
    await kv.flush();
  }, opts);
  await clock.step();
  await clock.step();
  run.cancel();
  const r = await run.done;
  assert.equal(r.code, "ECANCELLED");
  assert.deepEqual(r.rawMs, [10]);
  resume();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(writes, 0);
  assert.equal(r.storageCalls.writes, 0);
  assert.equal(clock.pending, 0);
});

test("a delayed timer cannot start work at or after deadline and a backwards clock fails closed", async () => {
  const clock = virtualClock(),
    bench = createBenchmark({ clock });
  const run = bench.startCommit(() => assert.fail("past deadline"), opts);
  await clock.step(101);
  const r = await run.done;
  assert.equal(r.status, "timed-out");
  assert.equal(r.commitCalls, 0);
  assert.equal(r.sampleCount, 0);
  const invalid = bench.start("blank", opts);
  await clock.step();
  clock.now = () => 50;
  await clock.step();
  const b = await invalid.done;
  assert.equal(b.status, "failed");
  assert.equal(b.code, "EIO");
  assert.equal(clock.pending, 0);
});

test("omitting samples permits only one write, even for duplicate or detached flush", async () => {
  const clock = virtualClock();
  let release,
    permit,
    writes = 0;
  const storage = {
    setStorage() {
      writes++;
      return new Promise((resolve) => {
        release = resolve;
      });
    },
  };
  const bench = createBenchmark({ clock, storage });
  const run = bench.startCommit((kv) => {
    permit = kv;
    kv.flush();
    kv.flush();
  });
  await clock.step();
  await clock.step();
  assert.equal(writes, 1);
  await assert.rejects(permit.flush(), code("ECLOSED"));
  release();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(clock.pending, 0, "no extra update may be scheduled");
  const r = await run.done;
  assert.equal(r.status, "completed");
  assert.equal(r.requestedSamples, 1);
  assert.equal(r.commitCalls, 1);
  assert.deepEqual(r.storageCalls, { reads: 0, writes: 1 });
});

test("a timer adapter cleanup failure still seals the run and ignores stale ticks", async () => {
  const clock = virtualClock(),
    bench = createBenchmark({ clock });
  const run = bench.startCommit((kv) => kv.flush(), opts);
  clock.clearTimeout = () => {
    throw Error("timer host failed");
  };
  run.cancel();
  const r = await run.done;
  assert.equal(r.status, "failed");
  assert.equal(r.code, "EIO");
  await clock.step();
  await clock.step();
  assert.equal(r.commitCalls, 0);
  assert.equal(r.sampleCount, 0);
});

test("bad limits or scheduler are rejected before allocating work", () => {
  const clock = virtualClock(),
    bench = createBenchmark({ clock });
  for (const invalid of [
    { samples: 513 },
    { samples: 0 },
    { samples: 1.5 },
    { intervalMs: 0 },
    { timeoutMs: Infinity },
    { timeoutMs: -1 },
    { intervalMs: NaN },
  ]) {
    assert.throws(() => bench.start("memory", invalid), code("EINVAL"));
  }
  assert.throws(() => createBenchmark({ clock: { now: Date.now } }), code("EINVAL"));
  assert.equal(clock.pending, 0);
});
