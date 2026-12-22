// @ts-nocheck
import { createPageScope } from "./core.js";
import { SDKError } from "./errors.js";
import { isMeasuredViewport } from "./measured-viewport.js";

const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
function check(ok, message) {
  if (!ok) throw new SDKError("EINVAL", message);
}
function open(scope) {
  if (scope.closed) throw new SDKError("ECLOSED", "Page scope is closed");
}
function hostError(error) {
  return error instanceof SDKError ? error : new SDKError("EIO", "Falcon host operation failed");
}
function invoke(host, name, args) {
  if (!host || typeof host[name] !== "function")
    throw new SDKError("ENOTSUP", name + " unavailable");
  try {
    return host[name](...args);
  } catch (error) {
    throw hostError(error);
  }
}

/* The application supplies its host global object. Never discover one from the SDK. */
function prepareRuntime(runtime) {
  if (runtime.window === undefined) runtime.window = {};
  const window = runtime.window;
  if (window && (typeof window === "object" || typeof window === "function")) {
    for (const name of ["requestAnimationFrame", "cancelAnimationFrame"]) {
      if (window[name] === undefined && typeof runtime[name] === "function")
        window[name] = runtime[name].bind(runtime);
    }
  }
  if (runtime.process === undefined) runtime.process = {};
  const process = runtime.process;
  if (process && typeof process === "object") {
    if (process.env === undefined) process.env = {};
    if (process.env && typeof process.env === "object" && process.env.NODE_ENV === undefined)
      process.env.NODE_ENV = "production";
  }
}

/** Return a Falcon App class; launch installs a page base bound to these explicit hosts. */
export function createFalconApp(options) {
  check(isRecord(options), "Expected Falcon app options");
  const { falcon, Vue, runtime, setViewPort, display } = options;
  check(
    display === undefined ||
      (isRecord(display) && typeof display.applyUnscaledViewport === "function"),
    "Expected explicit per-app display port",
  );
  check(
    display === undefined || setViewPort === undefined,
    "Do not combine manual and built-in viewport scaling",
  );
  check(
    isRecord(falcon) &&
      typeof falcon.App === "function" &&
      typeof falcon.Page === "function" &&
      typeof falcon.useDefaultBasePageClass === "function",
    "Expected explicit Falcon host",
  );
  check(
    Vue === undefined ||
      (Vue && (typeof Vue === "function" || typeof Vue === "object") && isRecord(Vue.prototype)),
    "Expected explicit Vue constructor",
  );
  check(isRecord(runtime), "Expected explicit runtime object");
  check(
    setViewPort === undefined || (Number.isInteger(setViewPort) && setViewPort > 0),
    "Expected positive viewport width",
  );
  prepareRuntime(runtime);

  const resources = new WeakMap();
  function timer(page, repeating, callback, ms, args, animation = false) {
    const { scope, timeouts, intervals, frames } = resources.get(page);
    open(scope);
    check(
      typeof callback === "function" &&
        (animation || (Number.isInteger(ms) && ms >= 0 && ms <= 2147483647)),
      "Invalid page timer",
    );
    const timers = animation ? frames : repeating ? intervals : timeouts;
    const set = animation ? "requestAnimationFrame" : repeating ? "setInterval" : "setTimeout",
      clear = animation ? "cancelAnimationFrame" : repeating ? "clearInterval" : "clearTimeout";
    const host = animation && typeof runtime[set] !== "function" ? runtime.window : runtime;
    if (!host || typeof host[set] !== "function" || typeof host[clear] !== "function")
      throw new SDKError("ENOTSUP", "Runtime timers unavailable");
    let token,
      ready = false,
      active = true,
      forget = () => {};
    function stop() {
      active = false;
      forget();
      if (!ready) return;
      ready = false;
      timers.delete(token);
      invoke(host, clear, [token]);
    }
    forget = scope.own(stop);
    try {
      const fire = (...values) => {
        if (!active || scope.closed) return;
        if (!repeating) {
          active = false;
          ready = false;
          forget();
          timers.delete(token);
        }
        callback(...(animation ? values : args));
      };
      token = invoke(host, set, animation ? [fire] : [fire, ms]);
      ready = true;
    } catch (error) {
      active = false;
      forget();
      throw error;
    }
    // A host can call back synchronously before returning its timer token.
    if (!active || scope.closed) stop();
    else timers.set(token, stop);
    return token;
  }

  class BasePage extends falcon.Page {
    constructor(...args) {
      super(...args);
      const scope = createPageScope();
      Object.defineProperty(this, "pageScope", { value: scope, enumerable: true });
      resources.set(this, {
        scope,
        events: new Set(),
        timeouts: new Map(),
        intervals: new Map(),
        frames: new Map(),
      });
    }

    on(name, callback) {
      const { scope, events } = resources.get(this);
      open(scope);
      check(
        typeof name === "string" && name.length > 0 && typeof callback === "function",
        "Invalid page event",
      );
      if (typeof falcon.on !== "function" || typeof falcon.off !== "function")
        throw new SDKError("ENOTSUP", "Falcon events unavailable");
      let token,
        ready = false,
        active = true,
        forget = () => {};
      const record = {
        name,
        callback,
        get token() {
          return token;
        },
        stop,
      };
      function wrapped(...args) {
        if (active && !scope.closed) return callback.apply(this, args);
      }
      function stop() {
        active = false;
        forget();
        events.delete(record);
        if (!ready) return;
        ready = false;
        // Some callback hosts remove every listener for a nullish token; zero is valid.
        invoke(falcon, "off", [name, token ?? wrapped]);
      }
      forget = scope.own(stop);
      events.add(record);
      try {
        token = invoke(falcon, "on", [name, wrapped]);
        ready = true;
      } catch (error) {
        active = false;
        forget();
        events.delete(record);
        // Some hosts install a listener before throwing, without returning its token.
        try {
          invoke(falcon, "off", [name, wrapped]);
        } catch (_) {}
        throw error;
      }
      if (!active || scope.closed) stop();
      return token;
    }

    off(name, callback) {
      check(typeof name === "string" && name.length > 0, "Invalid page event");
      // Match owned tokens rather than consulting Falcon's global eventMap.
      for (const record of Array.from(resources.get(this).events)) {
        if (
          record.name === name &&
          (callback === undefined || callback === record.callback || callback === record.token)
        )
          record.stop();
      }
    }

    trigger(name, ...args) {
      return invoke(falcon, "trigger", [name, ...args]);
    }
    setTimeout(callback, ms, ...args) {
      return timer(this, false, callback, ms, args);
    }
    setInterval(callback, ms, ...args) {
      return timer(this, true, callback, ms, args);
    }
    clearTimeout(token) {
      const stop = resources.get(this).timeouts.get(token);
      if (stop) stop();
    }
    clearInterval(token) {
      const stop = resources.get(this).intervals.get(token);
      if (stop) stop();
    }
    requestAnimationFrame(callback) {
      return timer(this, false, callback, undefined, [], true);
    }
    cancelAnimationFrame(token) {
      const stop = resources.get(this).frames.get(token);
      if (stop) stop();
    }
    sleep(ms) {
      const { scope } = resources.get(this);
      return new Promise((resolve, reject) => {
        open(scope);
        let settled = false;
        const forget = scope.own(() => {
          if (!settled) {
            settled = true;
            reject(new SDKError("ECLOSED", "Page scope is closed"));
          }
        });
        try {
          this.setTimeout(() => {
            if (!settled) {
              settled = true;
              forget();
              resolve();
            }
          }, ms);
        } catch (error) {
          if (!settled) {
            settled = true;
            forget();
            reject(error);
          }
        }
      });
    }
    release() {
      resources.get(this).scope.dispose();
    }

    onLoad(options) {
      super.onLoad(options);
      this.options = options;
    }
    onNewOptions(options) {
      super.onNewOptions(options);
      this.options = options;
    }
    onShow(...args) {
      super.onShow(...args);
      resources.get(this).scope.emit("show");
      if (this.$root && typeof this.$root.onShow === "function") this.$root.onShow(...args);
    }
    onHide(...args) {
      super.onHide(...args);
      resources.get(this).scope.emit("hide");
      if (this.$root && typeof this.$root.onHide === "function") this.$root.onHide(...args);
    }
    onUnload(...args) {
      try {
        super.onUnload(...args);
        if (this.$root && typeof this.$root.onUnload === "function") this.$root.onUnload(...args);
      } finally {
        this.release();
      }
    }
    beforeVueInstantiate(hostVue) {
      const constructor = hostVue === undefined ? Vue : hostVue;
      check(constructor && isRecord(constructor.prototype), "Expected page Vue constructor");
      constructor.prototype.$workspace = runtime.$workspace;
      constructor.prototype.$appid = runtime.$appid;
    }
  }

  return class App extends falcon.App {
    applyMeasuredViewport(viewport) {
      check(isMeasuredViewport(viewport), "Expected active measured viewport");
      // Firmware-specific 1:1 setup must be verified by the port, not inferred from a setter name.
      if (!display) throw new SDKError("ENOTSUP", "Unscaled display port unavailable");
      const applied = invoke(display, "applyUnscaledViewport", [
        this,
        { width: viewport.width, height: viewport.height },
      ]);
      if (applied !== true) throw new SDKError("EIO", "Unscaled viewport was not acknowledged");
      return viewport;
    }
    onLaunch(...args) {
      super.onLaunch(...args);
      if (setViewPort !== undefined) this.setViewPort(setViewPort);
      falcon.useDefaultBasePageClass(BasePage);
    }
    onShow(...args) {
      super.onShow(...args);
    }
    onHide(...args) {
      super.onHide(...args);
    }
    onDestroy(...args) {
      super.onDestroy(...args);
    }
  };
}
