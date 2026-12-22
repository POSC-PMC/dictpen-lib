import test from "node:test";
import assert from "node:assert/strict";
import * as core from "../dist/features/core/universal/index.js";

const hasCode = (code) => (error) => error?.name === "SDKError" && error.code === code;

function host() {
  const calls = [],
    eventMap = Object.create(null),
    timeouts = new Map(),
    intervals = new Map();
  let nextEvent = 0,
    nextTimer = 0,
    BasePage;
  class App {
    constructor(...args) {
      calls.push(["app.constructor", ...args]);
    }
    onLaunch(...args) {
      calls.push(["app.launch", ...args]);
    }
    onShow(...args) {
      calls.push(["app.show", ...args]);
    }
    onHide(...args) {
      calls.push(["app.hide", ...args]);
    }
    onDestroy(...args) {
      calls.push(["app.destroy", ...args]);
    }
    setViewPort(width) {
      calls.push(["viewport", width]);
    }
  }
  class Page {
    constructor(...args) {
      calls.push(["page.constructor", ...args]);
      this.$root = {};
    }
    onLoad(...args) {
      calls.push(["page.load", ...args]);
    }
    onNewOptions(...args) {
      calls.push(["page.options", ...args]);
    }
    onShow(...args) {
      calls.push(["page.show", ...args]);
    }
    onHide(...args) {
      calls.push(["page.hide", ...args]);
    }
    onUnload(...args) {
      calls.push(["page.unload", ...args]);
      if (this.unloadError) throw this.unloadError;
    }
  }
  const falcon = {
    App,
    Page,
    eventMap,
    useDefaultBasePageClass(PageClass) {
      BasePage = PageClass;
      calls.push(["register"]);
    },
    on(name, callback) {
      const token = nextEvent++;
      (eventMap[name] ||= []).push({ id: token, callback });
      return token;
    },
    off(name, token) {
      calls.push(["off", name, token]);
      eventMap[name] = (eventMap[name] || []).filter(
        (row) => row.id !== token && row.callback !== token,
      );
    },
    trigger(name, ...args) {
      for (const row of [...(eventMap[name] || [])]) row.callback.apply(falcon, args);
    },
  };
  const runtime = {
    $workspace: "/private/app",
    $appid: "8009991234560001",
    requestAnimationFrame(callback) {
      assert.equal(this, runtime);
      calls.push(["raf", callback]);
      return 7;
    },
    cancelAnimationFrame(token) {
      assert.equal(this, runtime);
      calls.push(["cancel.raf", token]);
    },
    setTimeout(callback, ms) {
      assert.equal(this, runtime);
      const token = nextTimer++;
      timeouts.set(token, { callback, ms });
      return token;
    },
    clearTimeout(token) {
      assert.equal(this, runtime);
      calls.push(["clear.timeout", token]);
      timeouts.delete(token);
    },
    setInterval(callback, ms) {
      assert.equal(this, runtime);
      const token = nextTimer++;
      intervals.set(token, { callback, ms });
      return token;
    },
    clearInterval(token) {
      assert.equal(this, runtime);
      calls.push(["clear.interval", token]);
      intervals.delete(token);
    },
  };
  function Vue() {}
  return {
    falcon,
    Vue,
    runtime,
    calls,
    timeouts,
    intervals,
    get BasePage() {
      return BasePage;
    },
  };
}

function create(options) {
  assert.equal(
    typeof core.createFalconApp,
    "function",
    "core must export the explicit Falcon app factory",
  );
  return core.createFalconApp(options);
}

function launch(h, options = {}) {
  const App = create({ falcon: h.falcon, Vue: h.Vue, runtime: h.runtime, ...options });
  const app = new App();
  app.onLaunch({ path: "pages/home" });
  return { app, page: new h.BasePage() };
}

test("unloading a sleeping page rejects instead of leaving its caller pending, including timer cleanup failure", async () => {
  for (const failCleanup of [false, true]) {
    const h = host();
    if (failCleanup)
      h.runtime.clearTimeout = () => {
        throw Error("host cancellation failed");
      };
    const { page } = launch(h);
    const waiting = page.sleep(20).then(
      () => "resolved",
      (error) => error.code,
    );
    page.release();
    assert.equal(
      await Promise.race([
        waiting,
        new Promise((resolve) => setTimeout(() => resolve("pending"), 5)),
      ]),
      "ECLOSED",
    );
  }
});

test("factory returns an App class and registers its page base only during launch", () => {
  const h = host(),
    options = { path: "pages/home", query: { id: 3 } };
  const App = create({ falcon: h.falcon, Vue: h.Vue, runtime: h.runtime, setViewPort: 750 });
  assert.equal(h.BasePage, undefined);
  const app = new App("app-arg");
  assert.ok(app instanceof h.falcon.App);
  app.onLaunch(options);
  app.onShow("show");
  app.onHide("hide");
  app.onDestroy("destroy");
  assert.deepEqual(h.calls, [
    ["app.constructor", "app-arg"],
    ["app.launch", options],
    ["viewport", 750],
    ["register"],
    ["app.show", "show"],
    ["app.hide", "hide"],
    ["app.destroy", "destroy"],
  ]);
  assert.ok(new h.BasePage() instanceof h.falcon.Page);
});

test("Falcon supplies the real per-page Vue constructor without a static Vue import", () => {
  const h = host();
  const App = create({ falcon: h.falcon, runtime: h.runtime });
  new App().onLaunch();
  const page = new h.BasePage();
  function HostVue() {}
  page.beforeVueInstantiate(HostVue);
  assert.equal(HostVue.prototype.$appid, "8009991234560001");
  assert.equal(HostVue.prototype.$workspace, "/private/app");
});

test("page-provided Vue takes precedence over an optional constructor fallback", () => {
  const h = host(),
    { page } = launch(h);
  function HostVue() {}
  page.beforeVueInstantiate(HostVue);
  assert.equal(HostVue.prototype.$appid, "8009991234560001");
  assert.equal(h.Vue.prototype.$appid, undefined);
});

test("page options update after superclass hooks and root lifecycle hooks keep their receiver", () => {
  const h = host(),
    { page } = launch(h);
  const initial = { room: "a" },
    update = { room: "b" },
    root = page.$root;
  root.onShow = function (...args) {
    assert.equal(this, root);
    h.calls.push(["root.show", ...args]);
  };
  root.onHide = function (...args) {
    assert.equal(this, root);
    h.calls.push(["root.hide", ...args]);
  };
  root.onUnload = function (...args) {
    assert.equal(this, root);
    h.calls.push(["root.unload", ...args]);
  };
  page.onLoad(initial);
  assert.equal(page.options, initial);
  page.onNewOptions(update);
  assert.equal(page.options, update);
  page.onShow("shown");
  page.onHide("hidden");
  page.onUnload("unloaded");
  assert.deepEqual(h.calls.slice(4), [
    ["page.load", initial],
    ["page.options", update],
    ["page.show", "shown"],
    ["root.show", "shown"],
    ["page.hide", "hidden"],
    ["root.hide", "hidden"],
    ["page.unload", "unloaded"],
    ["root.unload", "unloaded"],
  ]);
  assert.equal(page.pageScope.closed, true);
});

test("page resources and page-scope listeners are released even if either unload hook throws", () => {
  for (const failing of ["super", "root"]) {
    const h = host(),
      { page } = launch(h),
      error = new Error(failing),
      events = [];
    page.on("change", () => events.push("event"));
    page.setTimeout(() => events.push("timeout"), 10);
    page.setInterval(() => events.push("interval"), 10);
    page.pageScope.on("unload", () => events.push("unload"));
    if (failing === "super") page.unloadError = error;
    else
      page.$root.onUnload = () => {
        throw error;
      };
    assert.throws(
      () => page.onUnload(),
      (e) => e === error,
    );
    assert.equal(page.pageScope.closed, true);
    assert.equal(h.falcon.eventMap.change.length, 0);
    assert.equal(h.timeouts.size, 0);
    assert.equal(h.intervals.size, 0);
    assert.deepEqual(events, ["unload"]);
    const before = h.calls.length;
    page.release();
    assert.equal(h.calls.length, before, "release is idempotent");
  }
});

test("missing roots are harmless and show/hide are emitted through the shared page scope", () => {
  const h = host(),
    { page } = launch(h),
    events = [];
  page.$root = null;
  page.pageScope.on("show", () => events.push("show"));
  page.pageScope.on("hide", () => events.push("hide"));
  page.onShow();
  page.onShow();
  page.onHide();
  page.onUnload();
  assert.deepEqual(events, ["show", "hide"]);
});

test("events return Falcon tokens, preserve callback receiver and only remove the owning page tokens", () => {
  const h = host(),
    { page } = launch(h),
    other = new h.BasePage(),
    received = [];
  function callback(value) {
    assert.equal(this, h.falcon);
    received.push(value);
  }
  const first = page.on("change", callback),
    second = page.on("change", callback);
  other.on("change", (value) => received.push("other:" + value));
  assert.equal(first, 0);
  assert.equal(second, 1);
  page.trigger("change", "a");
  assert.deepEqual(received, ["a", "a", "other:a"]);
  page.off("change", first);
  page.trigger("change", "b");
  page.off("change", callback);
  page.trigger("change", "c");
  page.on("change", callback);
  page.off("change");
  page.release();
  page.trigger("change", "d");
  assert.deepEqual(received, ["a", "a", "other:a", "b", "other:b", "other:c", "other:d"]);
  other.release();
  assert.equal(h.falcon.eventMap.change.length, 0);
});

test("runtime timers keep host tokens, forget completed timeouts and guard callbacks after release", async () => {
  const h = host(),
    { page } = launch(h),
    received = [];
  const once = page.setTimeout((value) => received.push(value), 12, "once");
  assert.equal(once, 0);
  assert.equal(h.timeouts.get(once).ms, 12);
  const completed = h.timeouts.get(once).callback;
  h.timeouts.delete(once);
  completed();
  const cancelled = page.setTimeout(() => received.push("cancelled"), 15);
  const interval = page.setInterval((value) => received.push(value), 20, "tick");
  const staleTimeout = h.timeouts.get(cancelled).callback,
    staleInterval = h.intervals.get(interval).callback;
  staleInterval();
  page.clearTimeout(cancelled);
  page.clearInterval(interval);
  const sleep = page.sleep(30),
    sleepToken = [...h.timeouts.keys()][0];
  h.timeouts.get(sleepToken).callback();
  h.timeouts.delete(sleepToken);
  await sleep;
  page.release();
  completed();
  staleTimeout();
  staleInterval();
  assert.deepEqual(received, ["once", "tick"]);
  assert.equal(
    h.calls.some((row) => row[0] === "clear.timeout" && row[1] === once),
    false,
  );
  assert.equal(h.timeouts.size, 0);
  assert.equal(h.intervals.size, 0);
  assert.throws(() => page.on("late", () => {}), hasCode("ECLOSED"));
  assert.throws(() => page.setTimeout(() => {}, 1), hasCode("ECLOSED"));
  assert.throws(() => page.setInterval(() => {}, 1), hasCode("ECLOSED"));
});

test("cleanup continues past host failures and stale callbacks cannot run", () => {
  const h = host(),
    { page } = launch(h),
    received = [];
  page.on("change", () => received.push("event"));
  const event = h.falcon.eventMap.change[0].callback;
  page.setTimeout(() => received.push("timeout"), 1);
  const timeout = [...h.timeouts.values()][0].callback;
  page.setInterval(() => received.push("interval"), 1);
  const interval = [...h.intervals.values()][0].callback;
  h.falcon.off = () => {
    h.calls.push(["off.failed"]);
    throw Error("host off failed");
  };
  const clear = h.runtime.clearTimeout;
  h.runtime.clearTimeout = function (token) {
    clear.call(this, token);
    throw Error("host timer failed");
  };
  page.onUnload();
  event();
  timeout();
  interval();
  assert.deepEqual(received, []);
  assert.equal(h.timeouts.size, 0);
  assert.equal(h.intervals.size, 0);
  assert.equal(h.calls.filter((row) => row[0] === "off.failed").length, 1);
});

test("synchronous unload during event registration cannot leak a token registered afterwards", () => {
  const h = host(),
    { page } = launch(h),
    on = h.falcon.on;
  h.falcon.on = function (name, callback) {
    callback();
    return on.call(this, name, callback);
  };
  page.on("load-and-close", () => page.onUnload());
  assert.equal(page.pageScope.closed, true);
  assert.equal(h.falcon.eventMap["load-and-close"].length, 0);
});

test("Vue metadata comes only from the injected runtime and is refreshed before instantiation", () => {
  const h = host(),
    { page } = launch(h);
  page.beforeVueInstantiate(h.Vue);
  assert.equal(h.Vue.prototype.$workspace, "/private/app");
  assert.equal(h.Vue.prototype.$appid, "8009991234560001");
  h.runtime.$workspace = "/private/next";
  h.runtime.$appid = "8009991234560002";
  page.beforeVueInstantiate();
  assert.equal(h.Vue.prototype.$workspace, "/private/next");
  assert.equal(h.Vue.prototype.$appid, "8009991234560002");
  const second = host();
  launch(second).page.beforeVueInstantiate();
  assert.equal(second.Vue.prototype.$appid, "8009991234560001");
  assert.equal(h.Vue.prototype.$appid, "8009991234560002");
});

test("runtime polyfills fill only missing values without touching the actual host globals", () => {
  const h = host(),
    process = globalThis.process,
    window = globalThis.window;
  create({ falcon: h.falcon, Vue: h.Vue, runtime: h.runtime });
  const callback = () => {};
  assert.equal(h.runtime.window.requestAnimationFrame(callback), 7);
  h.runtime.window.cancelAnimationFrame(7);
  assert.equal(h.runtime.process.env.NODE_ENV, "production");
  assert.equal(globalThis.process, process);
  assert.equal(globalThis.window, window);
  const existingWindow = {
    requestAnimationFrame: () => 99,
    cancelAnimationFrame: () => "existing",
    document: {},
  };
  const existingProcess = { env: { NODE_ENV: "development", KEEP: "yes" }, platform: "falcon" };
  h.runtime.window = existingWindow;
  h.runtime.process = existingProcess;
  create({ falcon: h.falcon, Vue: h.Vue, runtime: h.runtime });
  assert.equal(h.runtime.window, existingWindow);
  assert.equal(h.runtime.process, existingProcess);
  assert.equal(existingWindow.requestAnimationFrame(), 99);
  assert.deepEqual(existingProcess, {
    env: { NODE_ENV: "development", KEEP: "yes" },
    platform: "falcon",
  });
  h.runtime.window = { document: existingWindow.document };
  h.runtime.process = { env: { KEEP: "yes" } };
  create({ falcon: h.falcon, Vue: h.Vue, runtime: h.runtime });
  assert.equal(h.runtime.window.document, existingWindow.document);
  assert.equal(h.runtime.window.requestAnimationFrame(callback), 7);
  assert.deepEqual(h.runtime.process.env, { KEEP: "yes", NODE_ENV: "production" });
});

test("factory rejects missing injections and invalid viewport sizes without consulting globals", () => {
  const h = host();
  for (const options of [
    undefined,
    null,
    [],
    {},
    { falcon: h.falcon },
    { falcon: h.falcon, Vue: h.Vue },
  ]) {
    assert.throws(() => create(options), hasCode("EINVAL"));
  }
  for (const setViewPort of [0, -1, NaN, "750"]) {
    assert.throws(
      () => create({ falcon: h.falcon, Vue: h.Vue, runtime: h.runtime, setViewPort }),
      hasCode("EINVAL"),
    );
  }
  assert.equal(h.BasePage, undefined);
});

for (const missing of [null, undefined]) {
  test(`callback host returning ${missing} retains another page's listener`, () => {
    const h = host(),
      { on, off } = h.falcon;
    h.falcon.on = (...args) => {
      on(...args);
      return missing;
    };
    h.falcon.off = (name, listener) => {
      if (listener == null) h.falcon.eventMap[name] = [];
      else off(name, listener);
    };
    const { page } = launch(h),
      other = new h.BasePage(),
      seen = [];
    page.on("change", () => seen.push("first"));
    other.on("change", () => seen.push("second"));
    page.onUnload();
    h.falcon.trigger("change");
    assert.deepEqual(seen, ["second"]);
    assert.equal(h.falcon.eventMap.change.length, 1);
    other.onUnload();
    assert.equal(h.falcon.eventMap.change.length, 0);
  });
}

test("sleep rejects on unload even when host cancellation fails, without retaining late continuations", async () => {
  const h = host(),
    { page } = launch(h);
  const waiting = page.sleep(30),
    rejected = assert.rejects(waiting, hasCode("ECLOSED"));
  const stale = [...h.timeouts.values()][0].callback,
    clear = h.runtime.clearTimeout;
  h.runtime.clearTimeout = function (token) {
    clear.call(this, token);
    throw Error("host cleanup failed");
  };
  page.onUnload();
  stale();
  page.release();
  await rejected;
  assert.equal(h.timeouts.size, 0);
  await assert.rejects(page.sleep(1), hasCode("ECLOSED"));
});

test("sleep rejects invalid or unavailable timers and handles synchronous completion", async () => {
  const h = host(),
    { page } = launch(h);
  await assert.rejects(page.sleep(-1), hasCode("EINVAL"));
  h.runtime.setTimeout = function (callback) {
    callback();
    return 99;
  };
  await page.sleep(0);
  assert.equal(h.calls.filter((row) => row[0] === "clear.timeout" && row[1] === 99).length, 1);
  delete h.runtime.setTimeout;
  await assert.rejects(page.sleep(1), hasCode("ENOTSUP"));
  page.release();
});

test("page animation frames own exact host tokens and ignore cancelled or unloaded delivery", () => {
  const h = host(),
    frames = new Map(),
    cancelled = [],
    received = [];
  let next = 0;
  h.runtime.requestAnimationFrame = function (callback) {
    assert.equal(this, h.runtime);
    const token = next++;
    frames.set(token, callback);
    return token;
  };
  h.runtime.cancelAnimationFrame = function (token) {
    assert.equal(this, h.runtime);
    cancelled.push(token);
    frames.delete(token);
  };
  const { page } = launch(h),
    other = new h.BasePage();
  const completed = page.requestAnimationFrame((value) => received.push(value));
  const fire = frames.get(completed);
  frames.delete(completed);
  fire(12);
  page.cancelAnimationFrame(completed);
  const stopped = page.requestAnimationFrame(() => received.push("cancelled")),
    stale = frames.get(stopped);
  page.cancelAnimationFrame(stopped);
  page.cancelAnimationFrame(stopped);
  stale(13);
  const own = page.requestAnimationFrame(() => received.push("unloaded")),
    late = frames.get(own);
  const foreign = other.requestAnimationFrame((value) => received.push("other:" + value));
  page.onUnload();
  late(14);
  assert.deepEqual(cancelled, [stopped, own]);
  assert.equal(frames.has(foreign), true);
  frames.get(foreign)(15);
  other.release();
  assert.deepEqual(received, [12, "other:15"]);
  assert.throws(() => page.requestAnimationFrame(() => {}), hasCode("ECLOSED"));
});

test("animation frames use an injected window host and cancel tokens returned after synchronous unload", () => {
  const h = host(),
    cancelled = [];
  delete h.runtime.requestAnimationFrame;
  delete h.runtime.cancelAnimationFrame;
  h.runtime.window = {
    requestAnimationFrame(callback) {
      assert.equal(this, h.runtime.window);
      callback(42);
      return 0;
    },
    cancelAnimationFrame(token) {
      assert.equal(this, h.runtime.window);
      cancelled.push(token);
    },
  };
  const { page } = launch(h);
  assert.equal(
    page.requestAnimationFrame((timestamp) => {
      assert.equal(timestamp, 42);
      page.onUnload();
    }),
    0,
  );
  assert.deepEqual(cancelled, [0]);
  const second = host();
  delete second.runtime.cancelAnimationFrame;
  const other = launch(second).page;
  assert.throws(() => other.requestAnimationFrame(() => {}), hasCode("ENOTSUP"));
  assert.throws(() => other.requestAnimationFrame(null), hasCode("EINVAL"));
  other.release();
});
