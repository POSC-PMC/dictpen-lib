// @ts-nocheck
import { SDKError } from "../../core/universal/errors.js";

// No module lookup, device probing, timers or event handlers at import/factory time.
const held = new WeakSet();
let imeBusy = false; // The IME is system-wide, even across different Global proxies.
const states = ["start", "pause", "resume", "finish", "stop", "error"];
const kinds = ["notice", "confirm", "error"];
const inputTypes = {
  text: "ZhCNPreferred",
  chinese: "ZhCNOnly",
  english: "EnUSPreferred",
  symbols: "SymbolsPreferred",
};
const codes = [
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
];
const error = (code, message) => new SDKError(code, message);
function fail(code, message) {
  throw error(code, message);
}
function check(ok, message) {
  if (!ok) fail("EINVAL", message);
}
function integrity(ok) {
  if (!ok) fail("EINTEGRITY", "Invalid media backend result");
}
function backend(e) {
  return error(
    e instanceof SDKError && codes.includes(e.code) ? e.code : "EIO",
    "Media backend operation failed",
  );
}
const has = (o, ...names) => !!o && names.every((n) => typeof o[n] === "function");
const ownKey = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const between = (n, a, b) => Number.isInteger(n) && n >= a && n <= b;
const isText = (s, max) => typeof s === "string" && s.length <= max;
const local = (s) =>
  isText(s, 4096) &&
  /^\/(?!\/)/.test(s) &&
  !/[\\\x00-\x1f\x7f]/.test(s) &&
  !s.split("/").some((v) => v === "." || v === "..") &&
  !s.endsWith("/");
const localMp3 = (s) => local(s) && /\.mp3$/i.test(s);
const remote = (s) =>
  isText(s, 4096) &&
  /^https?:\/\/[^/\s@?#]+(?:[/?#][^\s]*)?$/i.test(s) &&
  !/[\\\x00-\x1f\x7f]/.test(s);
const noop = () => {};
async function status(fn) {
  let n;
  try {
    n = await fn();
  } catch (e) {
    throw backend(e);
  }
  if (n !== 0) fail("EIO", "Falcon media method did not report success");
}
function drain(fns) {
  let bad = false;
  for (const fn of fns.splice(0).reverse()) {
    try {
      fn();
    } catch (_) {
      bad = true;
    }
  }
  if (bad) fail("EIO", "Failed to detach a media listener");
}

// Parse only known envelopes; never stringify arbitrary content. Ignore diagnostic UUIDs,
// unknown payloads and foreign sessions rather than replacing the caller's text.
function editResult(args, id) {
  const ids = [],
    uuid = /^[0-9a-f]{32}$/i;
  let answer;
  function visit(v, depth, envelope) {
    if (depth > 5 || v == null) return;
    if (typeof v === "string") {
      if (envelope && (uuid.test(v) || (id && v === id))) {
        ids.push(v);
        return;
      }
      if (envelope && v.length <= 32768 && /^\s*\{/.test(v)) {
        let obj;
        try {
          obj = JSON.parse(v);
        } catch (_) {
          /* literal editor text */
        }
        if (obj) {
          visit(obj, depth + 1, true);
          return;
        }
      }
      if (!answer) answer = { status: "confirmed", text: v };
      return;
    }
    if (typeof v !== "object" || Array.isArray(v)) return;
    if (typeof v.uuid === "string" && v.uuid) ids.push(v.uuid);
    if (
      v.editConfirmed === false ||
      v.editCanceled === true ||
      v.canceled === true ||
      v.cancel === true
    ) {
      answer = { status: "cancelled" };
      return;
    }
    for (const k of [
      "contents",
      "text",
      "inputText",
      "currentText",
      "content",
      "value",
      "textContent",
      "editContent",
      "jsonData",
      "result",
      "data",
    ]) {
      if (v[k] != null) {
        visit(v[k], depth + 1, k === "data" || k === "result" || k === "jsonData");
        if (answer) break;
      }
    }
  }
  for (const v of args) visit(v, 0, true);
  return id && ids.some((v) => v !== id) ? undefined : answer;
}

export function createMedia(options = {}) {
  check(options && typeof options === "object", "Expected media options");
  const { bindings: b = {}, ports = {}, falcon, authorize, tones = {} } = options;
  check(
    b &&
      ports &&
      tones &&
      typeof b === "object" &&
      typeof ports === "object" &&
      typeof tones === "object",
    "Invalid media bindings",
  );
  check(
    authorize === undefined || typeof authorize === "function",
    "Invalid authorization callback",
  );
  const timeout = options.operationTimeoutMs === undefined ? 30000 : options.operationTimeoutMs;
  check(between(timeout, 1, 600000), "Invalid operation timeout");
  const resources = new Set();
  let closed = false,
    disposal;
  const live = () => {
    if (closed) fail("ECLOSED", "Media scope is closed");
  };
  const smart = () => has(b.smta, "play", "stop");
  const mpp = () => has(b.mppAudio, "open", "play", "close");
  const video = () => has(b.mplayer, "open", "close");
  function supports(name) {
    if (closed) return false;
    switch (name) {
      case "camera.capture":
        return has(ports.camera, "capture");
      case "recorder.start":
        return has(ports.recorder, "start", "stop", "cancel");
      case "scanner.subscribe":
        return has(ports.scanner, "onText", "offText");
      case "keyboard.open":
        return (
          has(b.global, "startTextEdit", "closeTextEdit") &&
          (has(b.global.textEditFinished, "on", "off") || has(falcon, "on", "off"))
        );
      case "keyboard.close":
      case "keyboard.destroy":
        return supports("keyboard.open");
      case "recorder.stop":
      case "recorder.cancel":
        return supports("recorder.start");
      case "audio.play":
      case "audio.close":
        return smart() || mpp();
      case "audio.pause":
        return smart() && has(b.smta, "pause");
      case "audio.resume":
        return smart() && has(b.smta, "resume");
      case "audio.onState":
        return has(b.smta, "on", "off");
      case "audio.setOutput":
        return has(ports.audio, "setOutput");
      case "video.open":
      case "video.close":
        return video();
      case "video.start":
        return video() && has(b.mplayer, "start");
      case "video.pause":
        return video() && has(b.mplayer, "pause");
      case "clipboard.readText":
        return has(ports.clipboard, "readText");
      case "clipboard.writeText":
        return has(ports.clipboard, "writeText");
      case "tones.play":
        return (smart() || mpp()) && kinds.some((k) => ownKey(tones, k) && localMp3(tones[k]));
      case "battery.get":
        return has(b.power, "getInfo");
      case "battery.onLow":
        return has(b.power, "on", "off");
      case "network.onChange":
        return has(b.wifi, "on", "off");
      default:
        return false;
    }
  }
  function need(name) {
    live();
    if (!supports(name)) fail("ENOTSUP", "Unavailable: " + name);
  }
  function gesture(action) {
    if (!action || action.userGesture !== true) fail("EACCES", "A current user action is required");
  }
  function allow(permission, action) {
    gesture(action);
    let allowed;
    try {
      allowed = authorize && authorize(permission, action);
    } catch (_) {
      /* deny */
    }
    if (allowed !== true) {
      if (allowed && typeof allowed.then === "function") Promise.resolve(allowed).catch(noop);
      fail("EACCES", "Explicit permission is required");
    }
    live(); // authorization UI might have disposed this page synchronously
  }
  function listen(listener, attach) {
    check(typeof listener === "function", "Expected a listener");
    let active = true;
    const removers = [];
    const off = () => {
      if (!active) return;
      active = false;
      resources.delete(off);
      drain(removers);
    };
    const emit = (v) => {
      if (active && !closed) {
        try {
          listener(v);
        } catch (_) {
          /* isolate application callbacks */
        }
      }
    };
    resources.add(off);
    try {
      attach(emit, removers);
      if (!active || closed) {
        drain(removers);
        fail("ECLOSED", "Media scope is closed");
      }
    } catch (e) {
      off();
      throw backend(e);
    }
    return off;
  }
  function token(o, name, fn, removers) {
    const id = o.on(name, fn);
    integrity(Number.isInteger(id) && id >= 0);
    removers.push(() => o.off(id));
  }
  // One-shot reads never outlive a page from the caller's perspective. A camera port
  // must also register its hardware abort before it starts, and release on completion.
  function once(run) {
    live();
    return new Promise((resolve, reject) => {
      let done = false,
        cancelled = false,
        timer;
      const aborts = [];
      const signal = {
        get cancelled() {
          return cancelled;
        },
        onCancel(fn) {
          check(typeof fn === "function", "Expected cancellation handler");
          if (cancelled) fn();
          else if (!done) aborts.push(fn);
        },
      };
      const finish = (value, e) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resources.delete(dispose);
        aborts.length = 0;
        if (e) reject(e);
        else resolve(value);
      };
      const abort = (code) => {
        if (done) return;
        cancelled = true;
        let e = error(code, "Media operation interrupted");
        try {
          drain(aborts);
        } catch (err) {
          e = err;
        }
        finish(undefined, e);
      };
      const dispose = () => abort("ECLOSED");
      resources.add(dispose);
      timer = setTimeout(() => abort("ETIMEDOUT"), timeout);
      try {
        Promise.resolve(run(signal)).then(
          (v) => finish(v),
          (e) => finish(undefined, backend(e)),
        );
      } catch (e) {
        finish(undefined, backend(e));
      }
    });
  }
  // Acquire before entering the host. Closing fences new commands immediately, waits
  // for any in-flight host call, and then tears down just this acquisition, once.
  async function acquire(target, begin, end, interruptOpening = false) {
    live();
    if (held.has(target)) fail("EBUSY", "Media resource already in use");
    held.add(target);
    let ending = false,
      pending = null,
      cleanup,
      touched = false,
      finished = false,
      opening = true;
    let interrupt, timer;
    const interrupted = new Promise((_, reject) => {
      interrupt = reject;
    });
    const active = () => {
      live();
      if (ending) fail("ECLOSED", "Media session is closed");
    };
    const close = () => {
      if (!ending) {
        ending = true;
        const wait = Promise.resolve(pending).catch(noop);
        if (opening) interrupt(error("ECLOSED", "Media opening interrupted"));
        const early = opening && interruptOpening && touched;
        // Recorder ports must be able to cancel a pending start. Falcon players
        // do not promise that ordering: wait for open there before closing.
        const teardown = early
          ? Promise.all([
              wait,
              Promise.resolve()
                .then(end)
                .then(
                  () => null,
                  (e) => backend(e),
                ),
            ]).then(([, e]) => {
              if (e) throw e;
            })
          : wait.then(() => {
              if (touched && !finished) return end();
            });
        // If release fails, never let a new caller claim that same uncertain device.
        cleanup = teardown
          .then(
            () => {
              held.delete(target);
            },
            (e) => {
              throw backend(e);
            },
          )
          .finally(() => resources.delete(close));
      }
      return cleanup;
    };
    resources.add(close);
    async function run(fn, terminal = false) {
      active();
      if (pending) fail("EBUSY", "Media command already pending");
      pending = Promise.resolve()
        .then(() => {
          active();
          return fn();
        })
        .then((value) => {
          if (terminal) finished = true;
          return value;
        });
      try {
        const value = await pending;
        active();
        return value;
      } catch (e) {
        throw backend(e);
      } finally {
        pending = null;
        if (terminal) await close();
      }
    }
    timer = setTimeout(() => interrupt(error("ETIMEDOUT", "Media open timed out")), timeout);
    try {
      await Promise.race([
        run(() => {
          touched = true;
          return begin(active);
        }),
        interrupted,
      ]);
      active();
    } catch (e) {
      const teardown = close();
      if (e instanceof SDKError && ["ECLOSED", "ETIMEDOUT"].includes(e.code)) teardown.catch(noop);
      else await teardown;
      throw e;
    } finally {
      opening = false;
      clearTimeout(timer);
    }
    return { close, run };
  }
  async function playback(src, tone) {
    const useSmart = smart(),
      host = useSmart ? b.smta : b.mppAudio;
    if (!useSmart && !localMp3(src)) fail("ENOTSUP", "MPP supports local MP3 only");
    const lease = await acquire(
      host,
      async (active) => {
        if (useSmart) await status(() => (tone ? host.play(src, 1, 1) : host.play(src, 0)));
        else {
          await status(() => host.open());
          active();
          await status(() => host.play({ filename: src, flag: 1 }));
        }
      },
      () => status(() => (useSmart ? host.stop() : host.close())),
    );
    const control = (method) =>
      lease.run(() => {
        if (!useSmart || !has(host, method)) fail("ENOTSUP", "Unavailable audio control");
        return status(() => host[method]());
      });
    return { close: lease.close, pause: () => control("pause"), resume: () => control("resume") };
  }
  function openKeyboard(config = {}, action) {
    need("keyboard.open");
    gesture(action);
    check(config && typeof config === "object", "Invalid keyboard configuration");
    const {
      initialText = "",
      placeholder = "",
      maxLength = 2000,
      keyboardType = "text",
      timeoutMs = 120000,
    } = config;
    check(
      between(maxLength, 1, 2000) &&
        isText(initialText, maxLength) &&
        isText(placeholder, 256) &&
        between(timeoutMs, 1, 600000),
      "Invalid keyboard options",
    );
    const numeric = keyboardType === "number";
    check(numeric || ownKey(inputTypes, keyboardType), "Unknown keyboard type");
    if (numeric && b.numberKeyboard !== true)
      fail("ENOTSUP", "Numeric keyboard not declared by profile");
    if (imeBusy) fail("EBUSY", "Another keyboard session is active");
    imeBusy = true;
    const g = b.global,
      removers = [];
    let timer,
      dispatchTimer,
      pending = false,
      completion,
      closeError,
      started = false,
      opening = true,
      done = false,
      id,
      resolve,
      reject;
    const queued = [];
    const result = new Promise((r, j) => {
      resolve = r;
      reject = j;
    });
    result.catch(noop);
    let released, releaseFailed;
    const cleanup = new Promise((r, j) => {
      released = r;
      releaseFailed = j;
    });
    cleanup.catch(noop);
    function release() {
      // A synchronous dispose can happen before startTextEdit returns.
      if (opening || !completion) return;
      const { value, e } = completion;
      completion = undefined;
      if (started) {
        started = false;
        try {
          g.closeTextEdit();
        } catch (err) {
          closeError = backend(err);
        }
      }
      // An uncertain native close must not release the system-wide lease.
      if (!closeError) imeBusy = false;
      resources.delete(destroy);
      if (closeError) releaseFailed(closeError);
      else released();
      if (closeError || e) reject(closeError || e);
      else resolve(value);
    }
    function finish(value, e) {
      if (done) return cleanup;
      done = true;
      pending = false;
      id = undefined;
      queued.length = 0;
      clearTimeout(timer);
      clearTimeout(dispatchTimer);
      try {
        drain(removers);
      } catch (err) {
        e = err;
      }
      completion = { value, e };
      release();
      return cleanup;
    }
    const destroy = () => finish(undefined, error("ECLOSED", "Keyboard session destroyed"));
    const onResult = (...args) => {
      if (done || pending) return;
      if (opening) {
        if (queued.length < 8) queued.push(args);
        return;
      }
      const value = editResult(args, id);
      if (!value) return;
      pending = true;
      const e =
        value.status === "confirmed" && value.text.length > maxLength
          ? error("ENOSPC", "Keyboard result exceeds limit")
          : null;
      // Leave the native signal stack before closing and dispatching the result.
      dispatchTimer = setTimeout(() => finish(value, e), 0);
    };
    resources.add(destroy);
    try {
      const sig = g.textEditFinished;
      if (has(sig, "on", "off")) {
        removers.push(() => sig.off(onResult));
        sig.on(onResult);
      }
      if (has(falcon, "on", "off")) {
        removers.push(() => falcon.off("textEditFinished", onResult));
        falcon.on("textEditFinished", onResult);
      }
      live();
      started = true;
      id = g.startTextEdit(
        JSON.stringify({
          inputType: numeric ? "NumberPreferred" : inputTypes[keyboardType],
          contents: initialText,
          placeholder,
          maxlength: maxLength,
          autofocus: true,
          showCursor: true,
          confirmButtonDisabledOnTextEmpty: false,
          multiLinesEditVisible: true,
          enterButtonText: "完成",
        }),
      );
      integrity(id === undefined || id === null || typeof id === "string");
      opening = false;
      if (done) release();
      else
        timer = setTimeout(
          () => finish(undefined, error("ETIMEDOUT", "Keyboard session timed out")),
          timeoutMs,
        );
      for (const args of queued.splice(0)) onResult(...args);
    } catch (e) {
      const err = backend(e);
      opening = false;
      finish(undefined, err);
      release();
      throw closeError || err;
    }
    return {
      result,
      close: () => {
        finish({ status: "cancelled" });
      },
      destroy: () => {
        destroy();
      },
    };
  }
  return {
    supports,
    keyboard: { open: openKeyboard },
    scanner: {
      subscribe(fn, action) {
        need("scanner.subscribe");
        allow("scan-text", action);
        return listen(fn, (emit, removers) => {
          const onText = (text) => {
            if (isText(text, 8192)) emit(text);
          };
          removers.push(() => ports.scanner.offText(onText));
          ports.scanner.onText(onText);
        });
      },
    },
    camera: {
      async capture(action) {
        need("camera.capture");
        allow("camera", action);
        const host = ports.camera;
        if (held.has(host)) fail("EBUSY", "Camera already in use");
        held.add(host);
        return once(async (signal) => {
          try {
            const image = await host.capture(signal);
            integrity(
              image &&
                image.bytes instanceof Uint8Array &&
                image.bytes.length > 0 &&
                ["image/jpeg", "image/png"].includes(image.mimeType),
            );
            if (image.bytes.length > 16 * 1024 * 1024) fail("ENOSPC", "Image exceeds limit");
            return { bytes: image.bytes, mimeType: image.mimeType };
          } finally {
            held.delete(host);
          }
        });
      },
    },
    audio: {
      async play(src) {
        need("audio.play");
        check(local(src) || remote(src), "Expected local path or HTTP(S) audio URL");
        return playback(src, false);
      },
      onState(fn) {
        need("audio.onState");
        return listen(fn, (emit, removers) => {
          for (const name of states) token(b.smta, name, () => emit(name), removers);
        });
      },
      async setOutput(output, action) {
        need("audio.setOutput");
        check(["speaker", "headphones"].includes(output), "Unknown audio output");
        allow("audio-output", action);
        await once(() => ports.audio.setOutput(output));
      },
    },
    video: {
      async open(src, rect) {
        need("video.open");
        check(local(src) && rect && typeof rect === "object", "Expected local video and rectangle");
        const { x, y, width, height, decoder = 2, loop = false } = rect;
        check(
          [x, y].every((n) => between(n, 0, 32767)) &&
            [width, height].every((n) => between(n, 1, 32767)) &&
            between(decoder, 0, 2) &&
            typeof loop === "boolean",
          "Invalid video rectangle/options",
        );
        const h = b.mplayer,
          lease = await acquire(
            h,
            () =>
              status(() =>
                h.open({
                  filename: src,
                  decoder,
                  loop: loop ? 1 : 0,
                  pos_x: x,
                  pos_y: y,
                  pos_w: width,
                  pos_h: height,
                }),
              ),
            () => status(() => h.close()),
          );
        const control = (method) =>
          lease.run(() => {
            if (!has(h, method)) fail("ENOTSUP", "Video control unavailable");
            return status(() => h[method]());
          });
        return { close: lease.close, start: () => control("start"), pause: () => control("pause") };
      },
    },
    recorder: {
      async start(opts, action) {
        need("recorder.start");
        check(opts && typeof opts === "object", "Expected recording options");
        const { format, fileName, maxDurationMs = 60000 } = opts;
        check(
          ["wav", "aac", "mp3"].includes(format) &&
            typeof fileName === "string" &&
            /^[A-Za-z0-9_-]{1,64}\.[a-z0-9]{1,4}$/.test(fileName) &&
            fileName.endsWith("." + format) &&
            between(maxDurationMs, 1, 600000),
          "Invalid recording options",
        );
        const r = ports.recorder;
        if (r.formats && (!Array.isArray(r.formats) || !r.formats.includes(format)))
          fail("ENOTSUP", "Recording format unavailable");
        allow("microphone", action);
        let timer;
        const lease = await acquire(
          r,
          () => r.start({ format, fileName, maxDurationMs }),
          () => {
            clearTimeout(timer);
            return r.cancel();
          },
          true,
        );
        try {
          live();
          timer = setTimeout(() => lease.close().catch(noop), maxDurationMs);
        } catch (e) {
          await lease.close();
          throw e;
        }
        return {
          cancel: lease.close,
          stop: () =>
            lease.run(async () => {
              const file = await r.stop();
              integrity(file && file.format === format && file.fileName === fileName);
              clearTimeout(timer);
              return { format, fileName };
            }, true),
        };
      },
    },
    clipboard: {
      async readText(action) {
        need("clipboard.readText");
        allow("clipboard-read", action);
        const s = await once(() => ports.clipboard.readText());
        integrity(typeof s === "string");
        if (s.length > 65536) fail("ENOSPC", "Clipboard exceeds limit");
        return s;
      },
      async writeText(text) {
        need("clipboard.writeText");
        check(isText(text, 65536), "Invalid clipboard text");
        await once(() => ports.clipboard.writeText(text));
      },
    },
    tones: {
      async play(kind) {
        live();
        check(kinds.includes(kind), "Unknown tone");
        need("tones.play");
        if (!ownKey(tones, kind) || !localMp3(tones[kind]))
          fail("ENOTSUP", "Tone asset unavailable");
        return playback(tones[kind], true);
      },
    },
    battery: {
      async get() {
        need("battery.get");
        const v = await once(() => b.power.getInfo());
        integrity(v && between(v.batteryPercent, 0, 100) && typeof v.isCharging === "boolean");
        return { percent: v.batteryPercent, charging: v.isCharging };
      },
      onLow(fn) {
        need("battery.onLow");
        return listen(fn, (emit, removers) =>
          token(
            b.power,
            "low",
            (v) => {
              if (v && between(v.battery, 0, 100)) emit({ percent: v.battery });
            },
            removers,
          ),
        );
      },
    },
    network: {
      onChange(fn) {
        need("network.onChange");
        return listen(fn, (emit, removers) => {
          for (const [name, online] of [
            ["connected", true],
            ["disconnected", false],
          ])
            token(b.wifi, name, () => emit({ type: "wifi", online }), removers);
        });
      },
    },
    dispose() {
      if (!closed) {
        closed = true;
        const all = Array.from(resources).reverse();
        let resolve, reject;
        disposal = new Promise((r, j) => {
          resolve = r;
          reject = j;
        }); // publish before invoking user/host cleanup
        Promise.all(
          all.map((fn) => {
            try {
              return Promise.resolve(fn()).then(
                () => true,
                () => false,
              );
            } catch (_) {
              return false;
            }
          }),
        ).then((ok) => {
          if (ok.includes(false)) reject(error("EIO", "Media cleanup failed"));
          else resolve();
        });
      }
      return disposal;
    },
  };
}
