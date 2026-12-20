import test from "node:test";
import assert from "node:assert/strict";
import * as core from "../dist/features/core/index.js";
const measure = (options) => {
  assert.equal(typeof core.measureViewport, "function");
  return core.measureViewport(options);
};
const design = { designWidth: 1000, designHeight: 300 };

test("render-layout dimensions drive manual scaling independently of reported hardware", async () => {
  const reported = { deviceWidth: 936, deviceHeight: 280 };
  let calls = 0;
  const task = measure({
    ...design,
    measure() {
      calls++;
      return { source: "canvas-layout", width: 800, height: 240 };
    },
  });
  const viewport = await task.result;
  assert.equal(calls, 1);
  assert.equal(viewport.width, 800);
  assert.equal(viewport.scale, 0.8);
  assert.deepEqual(viewport.toScreen(250, 150), { x: 200, y: 120 });
  assert.deepEqual(viewport.fromScreen(200, 120), { x: 250, y: 150 });
  assert.throws(() => viewport.toRaw(200, 120), { code: "ENOTSUP" });
  assert.deepEqual(reported, { deviceWidth: 936, deviceHeight: 280 });
});

test("buffer size and unknown layout never fall back to hardware dimensions", async () => {
  for (const sample of [
    { source: "canvas-buffer", width: 936, height: 280 },
    { source: "canvas-layout", width: 0, height: 280 },
  ]) {
    await assert.rejects(measure({ ...design, measure: () => sample }).result, {
      code: "EINTEGRITY",
    });
  }
});

test("page cancellation and measurement timeout reject while ignoring late layout replies", async () => {
  let reply;
  const task = measure({
    ...design,
    measure: () =>
      new Promise((resolve) => {
        reply = resolve;
      }),
    timeoutMs: 5,
  });
  await assert.rejects(task.result, { code: "ETIMEDOUT" });
  reply({ source: "renderer-layout", width: 800, height: 240 });
  const scope = core.createPageScope(),
    cancelled = measure({ ...design, measure: () => new Promise(() => {}), timeoutMs: 1000 });
  scope.own(cancelled.cancel);
  const result = assert.rejects(cancelled.result, { code: "ECANCELLED" });
  scope.dispose();
  await result;
});

test("app delegates manual scaling to an explicit per-app display port, without global configuration", async () => {
  const calls = [],
    falcon = {
      App: class {
        onLaunch() {}
        setViewPort(width) {
          calls.push(width);
        }
      },
      Page: class {},
      useDefaultBasePageClass() {},
      env: { deviceWidth: 936, deviceHeight: 280 },
    };
  const App = core.createFalconApp({
      falcon,
      runtime: {},
      display: {
        applyUnscaledViewport(app, size) {
          app.setViewPort(size.width);
          return true;
        },
      },
    }),
    app = new App();
  app.onLaunch();
  assert.deepEqual(calls, []);
  const layout = await measure({
    ...design,
    measure: () => ({ source: "renderer-layout", width: 800, height: 240 }),
  }).result;
  assert.equal(typeof app.applyMeasuredViewport, "function");
  assert.equal(app.applyMeasuredViewport(layout), layout);
  assert.deepEqual(calls, [800]);
  assert.equal(falcon.env.deviceWidth, 936);
  assert.throws(() => app.applyMeasuredViewport({ width: 936, height: 280 }), { code: "EINVAL" });
});

test("missing unscaled display contract is unsupported rather than guessing setViewPort semantics", async () => {
  const falcon = {
    App: class {
      setViewPort() {
        throw Error("must not guess");
      }
    },
    Page: class {},
    useDefaultBasePageClass() {},
  };
  const App = core.createFalconApp({ falcon, runtime: {} }),
    app = new App();
  const task = measure({
    ...design,
    measure: () => ({ source: "canvas-layout", width: 800, height: 240 }),
  });
  const layout = await task.result;
  assert.throws(() => app.applyMeasuredViewport(layout), { code: "ENOTSUP" });
  task.cancel();
  assert.throws(() => app.applyMeasuredViewport(layout), { code: "EINVAL" });
});
