import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createMedia } from "../dist/features/media/universal/media.js";
import { SDKError } from "../dist/features/core/universal/errors.js";

const gesture = { userGesture: true };
const noop = () => {};
const code = (value) => (e) => e instanceof SDKError && e.code === value;
function emitter() {
  let next = 0;
  const subs = new Map();
  return {
    subs,
    on(topic, fn) {
      const id = next++;
      subs.set(id, { topic, fn });
      return id;
    },
    off(id) {
      assert.ok(subs.delete(id));
    },
    emit(topic, ...args) {
      for (const entry of [...subs.values()]) if (entry.topic === topic) entry.fn(...args);
    },
  };
}
function editor(start = () => "a".repeat(32)) {
  const g = {
    closed: 0,
    handlers: new Set(),
    startTextEdit: start,
    closeTextEdit() {
      ++this.closed;
    },
  };
  g.textEditFinished = { on: (fn) => g.handlers.add(fn), off: (fn) => g.handlers.delete(fn) };
  g.send = (...args) => {
    for (const fn of [...g.handlers]) fn(...args);
  };
  return g;
}

test("empty and partial host is inert, method-level ENOTSUP, no implicit globals or fake state", async () => {
  const media = createMedia({
    bindings: {
      mplayer: {
        open() {
          assert.fail();
        },
      },
      scanInput: {
        initialize() {
          assert.fail();
        },
      },
    },
    ports: { clipboard: { writeText: noop } },
  });
  for (const name of [
    "camera.capture",
    "scanner.subscribe",
    "keyboard.open",
    "video.open",
    "audio.play",
    "audio.onState",
    "recorder.start",
    "audio.setOutput",
    "clipboard.readText",
    "tones.play",
    "network.onChange",
    "battery.get",
    "battery.onLow",
    "__proto__",
    "toString",
  ])
    assert.equal(media.supports(name), false, name);
  assert.equal(media.supports("clipboard.writeText"), true);
  await assert.rejects(media.clipboard.readText(gesture), code("ENOTSUP"));
  await assert.rejects(media.camera.capture(gesture), code("ENOTSUP"));
  assert.throws(() => media.scanner.subscribe(noop, gesture), code("ENOTSUP"));
  await media.dispose();
  assert.equal(media.supports("clipboard.writeText"), false);
  await assert.rejects(media.clipboard.writeText("a"), code("ECLOSED"));
});

test("sensitive actions require current interaction AND explicit action-specific authorization", async () => {
  let calls = 0,
    allowed = false;
  const asked = [];
  const ports = {
    camera: {
      capture() {
        calls++;
        return { bytes: Uint8Array.of(1), mimeType: "image/jpeg" };
      },
    },
    recorder: {
      start() {
        calls++;
      },
      stop: noop,
      cancel: noop,
    },
    scanner: {
      onText() {
        calls++;
      },
      offText: noop,
    },
    clipboard: {
      readText() {
        calls++;
        return "";
      },
      writeText: noop,
    },
    audio: {
      setOutput() {
        calls++;
      },
    },
  };
  const media = createMedia({
    ports,
    authorize(name, interaction) {
      asked.push(name);
      return interaction === gesture && allowed;
    },
  });
  const opts = { format: "wav", fileName: "clip.wav" };
  for (const interaction of [undefined, gesture]) {
    for (const p of [
      media.camera.capture(interaction),
      media.recorder.start(opts, interaction),
      media.audio.setOutput("headphones", interaction),
      media.clipboard.readText(interaction),
    ])
      await assert.rejects(p, code("EACCES"));
    assert.throws(() => media.scanner.subscribe(noop, interaction), code("EACCES"));
  }
  assert.equal(calls, 0);
  assert.deepEqual(
    new Set(asked),
    new Set(["camera", "microphone", "audio-output", "clipboard-read", "scan-text"]),
  );
  allowed = true;
  assert.equal((await media.camera.capture(gesture)).mimeType, "image/jpeg");
  assert.equal(await media.clipboard.readText(gesture), "");
  allowed = false;
  await assert.rejects(media.clipboard.readText(gesture), code("EACCES"));
  assert.equal(calls, 2);
  await media.dispose();
});

test("keyboard: config JSON; both event routes, UUID correlation, one result, empty string is valid", async () => {
  const id = "a".repeat(32),
    wrong = "b".repeat(32),
    listeners = new Set();
  let config;
  const global = editor((v) => {
    config = JSON.parse(v);
    return id;
  });
  const falcon = {
    on(name, fn) {
      assert.equal(name, "textEditFinished");
      listeners.add(fn);
    },
    off(name, fn) {
      assert.equal(name, "textEditFinished");
      assert.ok(listeners.delete(fn));
    },
  };
  const media = createMedia({ falcon, bindings: { global } });
  const o = { initialText: "旧", placeholder: "输入", maxLength: 9, keyboardType: "english" };
  const s = media.keyboard.open(o, gesture);
  assert.equal(config.inputType, "EnUSPreferred");
  assert.equal(config.contents, "旧");
  assert.equal(config.maxlength, 9);
  assert.equal(config.placeholder, "输入");
  assert.throws(() => media.keyboard.open({}, gesture), code("EBUSY"));
  global.send(id);
  global.send(wrong, "wrong");
  global.send({ uuid: wrong, contents: "wrong" });
  global.send({ unrelated: true });
  const late = [...listeners][0];
  late({
    type: "textEditFinished",
    data: JSON.stringify({ uuid: id, editConfirmed: true, contents: "" }),
  });
  global.send("late");
  assert.deepEqual(await s.result, { status: "confirmed", text: "" });
  assert.equal(global.handlers.size + listeners.size, 0);
  const s2 = media.keyboard.open({}, gesture);
  late("old");
  global.send(id, { data: { text: "new" } });
  assert.deepEqual(await s2.result, { status: "confirmed", text: "new" });
  await media.dispose();
  assert.equal(global.closed, 2);
});

test("keyboard: synchronous callback while opening, cancel without text, timeout, destroy and teardown", async () => {
  const global = editor(function () {
    this.send("b".repeat(32), "wrong");
    this.send({ uuid: "a".repeat(32), editCanceled: true });
    return "a".repeat(32);
  });
  const m = createMedia({ bindings: { global } });
  assert.deepEqual(await m.keyboard.open({}, gesture).result, { status: "cancelled" });
  global.startTextEdit = () => "";
  const s = m.keyboard.open({}, gesture);
  s.close();
  assert.deepEqual(await s.result, { status: "cancelled" });
  s.destroy();
  const t = m.keyboard.open({ timeoutMs: 5 }, gesture);
  await assert.rejects(t.result, code("ETIMEDOUT"));
  const d = m.keyboard.open({}, gesture);
  await m.dispose();
  await assert.rejects(d.result, code("ECLOSED"));
  assert.equal(global.closed, 4);
  assert.equal(global.handlers.size, 0);
});

test("cross-model scanner only forwards explicitly subscribed live text, unsubscribes exact handler", async () => {
  let captured,
    stopped = 0;
  const values = [];
  const ports = {
    scanner: {
      onText(fn) {
        captured = fn;
      },
      offText(fn) {
        assert.equal(fn, captured);
        stopped++;
      },
    },
  };
  const m = createMedia({ ports, authorize: () => true });
  const off = m.scanner.subscribe((x) => values.push(x), gesture);
  captured({});
  captured("一");
  off();
  captured("bad");
  off();
  await m.dispose();
  assert.deepEqual(values, ["一"]);
  assert.equal(stopped, 1);
});

test("video mplayer: local rectangle/open, explicit start, optional pause, close once", async () => {
  const calls = [];
  const mplayer = {
    open(o) {
      calls.push(o);
      return 0;
    },
    start() {
      calls.push("start");
      return 0;
    },
    close() {
      calls.push("close");
      return 0;
    },
  };
  const media = createMedia({ bindings: { mplayer } });
  assert.ok(media.supports("video.open"));
  assert.equal(media.supports("video.pause"), false);
  const v = await media.video.open("/app/sample.mp4", { x: 1, y: 2, width: 3, height: 4 });
  assert.deepEqual(calls, [
    { filename: "/app/sample.mp4", decoder: 2, loop: 0, pos_x: 1, pos_y: 2, pos_w: 3, pos_h: 4 },
  ]);
  await v.start();
  await assert.rejects(v.pause(), code("ENOTSUP"));
  await media.dispose();
  await v.close();
  await assert.rejects(v.start(), code("ECLOSED"));
  assert.deepEqual(calls.slice(1), ["start", "close"]);
});

test("handle method probes match partial video backend; unsupported start preserves independent pause", async () => {
  const m = createMedia({
    bindings: {
      mplayer: {
        open() {
          return 0;
        },
        close() {
          return 0;
        },
        pause() {
          return 0;
        },
      },
    },
  });
  assert.ok(m.supports("video.open"));
  assert.ok(m.supports("video.close"));
  assert.ok(m.supports("video.pause"));
  assert.equal(m.supports("video.start"), false);
  const v = await m.video.open("/test.mp4", { x: 0, y: 0, width: 1, height: 1 });
  await assert.rejects(v.start(), code("ENOTSUP"));
  await v.pause();
  await m.dispose();
});

test("number mode is profile-gated; Falcon-only results work without Global signal", async () => {
  let fn, input;
  const global = {
    startTextEdit(json) {
      input = JSON.parse(json).inputType;
    },
    closeTextEdit: noop,
  };
  const falcon = {
    on(_, f) {
      fn = f;
    },
    off(_, f) {
      assert.equal(f, fn);
    },
  };
  const m = createMedia({ falcon, bindings: { global } });
  assert.throws(() => m.keyboard.open({ keyboardType: "number" }, gesture), code("ENOTSUP"));
  await m.dispose();
  const n = createMedia({ falcon, bindings: { global, numberKeyboard: true } });
  const s = n.keyboard.open({ keyboardType: "number" }, gesture);
  assert.equal(input, "NumberPreferred");
  fn({ type: "textEditFinished", data: "123" });
  assert.deepEqual(await s.result, { status: "confirmed", text: "123" });
  await n.dispose();
});

test("smta playback and tone use distinct modes; native token events are removed, including token zero", async () => {
  const smta = emitter(),
    calls = [];
  smta.play = (...args) => {
    calls.push(args);
    return 0;
  };
  smta.stop = () => {
    calls.push("stop");
    return 0;
  };
  const seen = [];
  const m = createMedia({ bindings: { smta }, tones: { confirm: "/app/confirm.mp3" } });
  const off = m.audio.onState((v) => seen.push(v));
  smta.emit("start");
  smta.emit("finish");
  off();
  smta.emit("pause");
  assert.deepEqual(seen, ["start", "finish"]);
  assert.equal(smta.subs.size, 0);
  const p = await m.audio.play("https://example.invalid/sound.mp3");
  await assert.rejects(m.audio.play("/busy.mp3"), code("EBUSY"));
  await p.close();
  await assert.rejects(m.tones.play("error"), code("ENOTSUP"));
  const t = await m.tones.play("confirm");
  await t.close();
  await m.dispose();
  assert.deepEqual(calls, [
    ["https://example.invalid/sound.mp3", 0],
    "stop",
    ["/app/confirm.mp3", 1, 1],
    "stop",
  ]);
});

test("MPP local MP3 uses open/play/close; unavailable URL fails before opening", async () => {
  const calls = [];
  const mppAudio = {
    open() {
      calls.push("open");
      return 0;
    },
    play(o) {
      calls.push(o);
      return 0;
    },
    close() {
      calls.push("close");
      return 0;
    },
  };
  const m = createMedia({ bindings: { mppAudio } });
  await assert.rejects(m.audio.play("https://example.invalid/a.mp3"), code("ENOTSUP"));
  assert.deepEqual(calls, []);
  const audio = await m.audio.play("/app/a.mp3");
  await audio.close();
  await m.dispose();
  assert.deepEqual(calls, ["open", { filename: "/app/a.mp3", flag: 1 }, "close"]);
});

test("dispose during mpp open does not start playback afterwards; releases partially opened resource", async () => {
  let entered, resolve;
  const opening = new Promise((r) => (entered = r));
  const calls = [];
  const mppAudio = {
    open() {
      entered();
      return new Promise((r) => (resolve = r));
    },
    play() {
      assert.fail();
    },
    close() {
      calls.push("close");
      return 0;
    },
  };
  const m = createMedia({ bindings: { mppAudio } });
  const p = m.audio.play("/app/a.mp3");
  await opening;
  const disposed = m.dispose();
  resolve(0);
  await assert.rejects(p, code("ECLOSED"));
  await disposed;
  assert.deepEqual(calls, ["close"]);
});

test("A35, A43 use only documented Wi-Fi events and battery fields, rollback partial register", async () => {
  const wifi = emitter(),
    power = emitter();
  power.getInfo = () => ({ batteryPercent: 58, isCharging: false, other: "ignored" });
  const m = createMedia({ bindings: { wifi, power } });
  assert.deepEqual(await m.battery.get(), { percent: 58, charging: false });
  const values = [],
    lows = [];
  m.network.onChange((v) => values.push(v));
  m.battery.onLow((v) => lows.push(v));
  wifi.emit("connected", { ssid: "hidden" });
  wifi.emit("disconnected");
  power.emit("low", { name: "low", battery: 12 });
  power.emit("low", { battery: 999 });
  await m.dispose();
  wifi.emit("connected");
  assert.deepEqual(values, [
    { type: "wifi", online: true },
    { type: "wifi", online: false },
  ]);
  assert.deepEqual(lows, [{ percent: 12 }]);
  assert.equal(wifi.subs.size + power.subs.size, 0);
  const bad = emitter(),
    on = bad.on;
  bad.on = function (name, fn) {
    if (name === "disconnected") throw Error("secret");
    return on.call(this, name, fn);
  };
  assert.throws(() => createMedia({ bindings: { wifi: bad } }).network.onChange(noop), code("EIO"));
  assert.equal(bad.subs.size, 0);
});

test("recording only writes on explicit stop; dispose cancels instead of committing, format/filename validated", async () => {
  const calls = [];
  const recorder = {
    start(o) {
      calls.push(["start", o]);
    },
    stop() {
      calls.push("stop");
      return { fileName: "sample.wav", format: "wav" };
    },
    cancel() {
      calls.push("cancel");
    },
  };
  const m = createMedia({ ports: { recorder }, authorize: () => true }),
    opts = { format: "wav", fileName: "sample.wav" };
  await assert.rejects(
    m.recorder.start({ ...opts, fileName: "../sample.wav" }, gesture),
    code("EINVAL"),
  );
  assert.deepEqual(calls, []);
  const r = await m.recorder.start(opts, gesture);
  await assert.rejects(m.recorder.start(opts, gesture), code("EBUSY"));
  assert.deepEqual(await r.stop(), opts);
  const second = await m.recorder.start(opts, gesture);
  await m.dispose();
  await assert.rejects(second.stop(), code("ECLOSED"));
  assert.deepEqual(
    calls.map((x) => (Array.isArray(x) ? x[0] : x)),
    ["start", "stop", "start", "cancel"],
  );
});

test("recorder cancels a pending native start and refuses undeclared codecs before starting", async () => {
  let resolve,
    entering,
    cancels = 0;
  const entered = new Promise((r) => (entering = r));
  const recorder = {
    formats: ["wav"],
    start() {
      entering();
      return new Promise((r) => (resolve = r));
    },
    stop: noop,
    cancel() {
      cancels++;
      resolve();
    },
  };
  const m = createMedia({ ports: { recorder }, authorize: () => true });
  await assert.rejects(
    m.recorder.start({ fileName: "x.mp3", format: "mp3" }, gesture),
    code("ENOTSUP"),
  );
  const p = m.recorder.start({ fileName: "x.wav", format: "wav" }, gesture);
  await entered;
  const closed = m.dispose();
  await assert.rejects(p, code("ECLOSED"));
  await closed;
  assert.equal(cancels, 1);
});

test("bounded open returns timeout; late mpp completion is closed and never plays", async () => {
  let resolve,
    closed = 0;
  const mppAudio = {
    open() {
      return new Promise((r) => (resolve = r));
    },
    play() {
      assert.fail();
    },
    close() {
      closed++;
      return 0;
    },
  };
  const media = createMedia({ operationTimeoutMs: 6, bindings: { mppAudio } });
  await assert.rejects(media.audio.play("/a.mp3"), code("ETIMEDOUT"));
  await assert.rejects(media.audio.play("/b.mp3"), code("EBUSY"));
  resolve(0);
  await media.dispose();
  assert.equal(closed, 1);
});

test("camera cancellation is delivered on page disposal, no late bytes escape", async () => {
  let canceled = 0;
  const camera = {
    capture(signal) {
      return new Promise((_, reject) =>
        signal.onCancel(() => {
          canceled++;
          reject(new Error("discard"));
        }),
      );
    },
  };
  const m = createMedia({ ports: { camera }, authorize: () => true });
  const p = m.camera.capture(gesture);
  await m.dispose();
  await assert.rejects(p, code("ECLOSED"));
  assert.equal(canceled, 1);
});

test("errors redact backend details and refuse malformed data rather than inventing success", async () => {
  const power = { getInfo: () => ({ batteryPercent: 101, isCharging: true }) },
    clipboard = {
      readText() {
        throw Error("private-content");
      },
      writeText() {
        throw new SDKError("ENOSPC", "no more space");
      },
    };
  const m = createMedia({ bindings: { power }, ports: { clipboard }, authorize: () => true });
  await assert.rejects(m.battery.get(), code("EINTEGRITY"));
  await assert.rejects(
    m.clipboard.readText(gesture),
    (e) => code("EIO")(e) && !e.message.includes("private-content"),
  );
  await assert.rejects(m.clipboard.writeText("a"), code("ENOSPC"));
  await m.dispose();
  const mplayer = { open: () => 0, close: () => -1 };
  const uncertain = createMedia({ bindings: { mplayer } });
  const rect = { x: 0, y: 0, width: 1, height: 1 };
  const v = await uncertain.video.open("/app/item.mp4", rect);
  await assert.rejects(v.close(), code("EIO"));
  await assert.rejects(uncertain.video.open("/app/item.mp4", rect), code("EBUSY"));
  await uncertain.dispose();
});

test("keyboard: explicit cancellation wins over draft text and conflicting confirmation; legacy results still work", async () => {
  const id = "a".repeat(32),
    global = editor(),
    media = createMedia({ bindings: { global } });
  const cancelled = { status: "cancelled" },
    confirmed = { status: "confirmed", text: "new" };
  for (const [payload, expected] of [
    [JSON.stringify({ editConfirmed: false, text: "draft" }), cancelled],
    [{ data: { editConfirmed: false } }, cancelled],
    [{ editConfirmed: false, editCanceled: false, contents: "draft" }, cancelled],
    [{ editConfirmed: true, editCanceled: true, text: "draft" }, cancelled],
    [{ editConfirmed: true, text: "new" }, confirmed],
    [{ contents: "new" }, confirmed],
    ["new", confirmed],
  ]) {
    const session = media.keyboard.open({ initialText: "old" }, gesture);
    global.send("b".repeat(32), { editConfirmed: false });
    global.send(id, payload);
    global.send(id, "late");
    assert.deepEqual(await session.result, expected, JSON.stringify(payload));
  }
  await media.dispose();
});

test("keyboard: completion closes outside both signal stacks, detaches both routes and ignores reentrant results", async () => {
  const events = [],
    listeners = new Set(),
    global = editor();
  let inSignal = false,
    signal,
    event;
  const falcon = {
    on(_, fn) {
      listeners.add(fn);
    },
    off(_, fn) {
      assert.ok(listeners.delete(fn));
    },
  };
  const media = createMedia({ falcon, bindings: { global } });
  const other = createMedia({ bindings: { global: editor() } });
  global.closeTextEdit = () => {
    events.push({ type: "close", inSignal, listeners: global.handlers.size + listeners.size });
    ++global.closed;
    // The native close itself can synchronously emit on either captured route.
    signal("reentrant global");
    event({ data: "reentrant falcon" });
    assert.throws(() => other.keyboard.open({}, gesture), code("EBUSY"));
  };
  const session = media.keyboard.open({}, gesture);
  signal = [...global.handlers][0];
  event = [...listeners][0];
  const delivered = session.result.then((value) => {
    events.push({ type: "result" });
    return value;
  });
  inSignal = true;
  try {
    signal({ contents: "first" });
    event({ data: "duplicate" });
    signal({ editCanceled: true });
  } finally {
    inSignal = false;
  }
  assert.deepEqual(events, []);
  assert.equal(global.closed, 0);
  assert.throws(() => other.keyboard.open({}, gesture), code("EBUSY"));
  // A microtask is still too early: native completion must use a 0ms timer.
  await Promise.resolve();
  assert.deepEqual(events, []);
  assert.deepEqual(await delivered, { status: "confirmed", text: "first" });
  assert.deepEqual(events, [{ type: "close", inSignal: false, listeners: 0 }, { type: "result" }]);
  session.close();
  session.destroy();
  await media.dispose();
  assert.equal(global.closed, 1);
  const next = other.keyboard.open({}, gesture);
  next.close();
  await next.result;
  await other.dispose();
});

test("keyboard: dispose, timeout, close and destroy preempt queued completion and clear both timers", async (t) => {
  let nextTimer = 0;
  const timers = new Map();
  t.mock.method(globalThis, "setTimeout", (fn, ms) => {
    const id = ++nextTimer;
    timers.set(id, { fn, ms });
    return id;
  });
  t.mock.method(globalThis, "clearTimeout", (id) => {
    timers.delete(id);
  });
  for (const mode of ["dispose", "timeout", "close", "destroy"]) {
    const global = editor(),
      media = createMedia({ bindings: { global } }),
      session = media.keyboard.open({ timeoutMs: 50 }, gesture);
    const expiry = [...timers.values()].find((timer) => timer.ms === 50);
    global.send("discarded");
    const dispatch = [...timers.values()].find((timer) => timer.ms === 0);
    assert.ok(expiry);
    assert.ok(dispatch);
    assert.equal(timers.size, 2);
    if (mode === "dispose") await media.dispose();
    else if (mode === "timeout") expiry.fn();
    else session[mode]();
    if (mode === "close") assert.deepEqual(await session.result, { status: "cancelled" });
    else await assert.rejects(session.result, code(mode === "timeout" ? "ETIMEDOUT" : "ECLOSED"));
    assert.equal(timers.size, 0);
    assert.equal(global.closed, 1);
    assert.equal(global.handlers.size, 0);
    dispatch.fn();
    expiry.fn();
    session.close();
    session.destroy();
    await media.dispose();
    assert.equal(global.closed, 1);
    assert.equal(timers.size, 0);
  }
});

test("keyboard: synchronous dispose while opening waits for start to return, then closes once", async () => {
  const events = [];
  let media, disposed;
  const global = editor(function () {
    events.push("start");
    this.send({ contents: "discarded" });
    disposed = media.dispose();
    assert.equal(this.closed, 0);
    assert.equal(this.handlers.size, 0);
    events.push("return");
    return "a".repeat(32);
  });
  global.closeTextEdit = () => {
    events.push("close");
    ++global.closed;
  };
  media = createMedia({ bindings: { global } });
  const session = media.keyboard.open({}, gesture);
  await assert.rejects(session.result, code("ECLOSED"));
  await disposed;
  session.close();
  session.destroy();
  await media.dispose();
  assert.deepEqual(events, ["start", "return", "close"]);
  assert.equal(global.closed, 1);
  const other = createMedia({ bindings: { global: editor() } }),
    next = other.keyboard.open({}, gesture);
  next.close();
  await next.result;
  await other.dispose();
});

test("keyboard: over-limit completion is deferred, closed and rejected", async () => {
  const global = editor(),
    media = createMedia({ bindings: { global } }),
    session = media.keyboard.open({ maxLength: 1 }, gesture);
  global.send({ contents: "long" });
  assert.equal(global.closed, 0);
  await assert.rejects(session.result, code("ENOSPC"));
  assert.equal(global.closed, 1);
  assert.equal(global.handlers.size, 0);
  await media.dispose();
});

test("keyboard: native close failures reject accurately and keep the system-wide lease (isolated processes)", () => {
  const script = `
    import assert from 'node:assert/strict'
    const { createMedia }=await import(process.argv[1])
    const { SDKError }=await import(process.argv[2])
    const mode=process.argv[3], gesture={userGesture:true}, handlers=new Set(), listeners=new Set()
    const code=value=>e=>e instanceof SDKError && e.code===value
    let closes=0, stale
    const global={
      startTextEdit(){return 'a'.repeat(32)},
      closeTextEdit(){
        ++closes; assert.equal(handlers.size+listeners.size,0); stale({contents:'reentrant'})
        if(mode==='close')throw new SDKError('EACCES','private native details')
        throw Error('private native details')
      },
      textEditFinished:{on:fn=>handlers.add(fn),off:fn=>handlers.delete(fn)}
    }
    const falcon={on:(_,fn)=>listeners.add(fn),off:(_,fn)=>listeners.delete(fn)}
    const media=createMedia({falcon,bindings:{global}}), session=media.keyboard.open({timeoutMs:10},gesture)
    stale=[...handlers][0]
    if(mode==='completion')stale({contents:'must not resolve'})
    else if(mode==='dispose')await assert.rejects(media.dispose(),code('EIO'))
    else if(mode!=='timeout')session[mode]()
    const expected=mode==='close'?'EACCES':'EIO'
    await assert.rejects(session.result,e=>code(expected)(e)&&!e.message.includes('private'))
    assert.equal(closes,1); assert.equal(handlers.size+listeners.size,0)
    session.close(); session.destroy(); stale({contents:'late'}); assert.equal(closes,1)
    if(mode!=='dispose')await media.dispose()
    for(const bindings of [{global},{global:{...global}}]) {
      const other=createMedia({bindings})
      assert.throws(()=>other.keyboard.open({},gesture),code('EBUSY')); await other.dispose()
    }
  `;
  for (const mode of ["completion", "close", "destroy", "dispose", "timeout"]) {
    const child = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        script,
        new URL("../dist/features/media/universal/media.js", import.meta.url).href,
        new URL("../dist/features/core/universal/errors.js", import.meta.url).href,
        mode,
      ],
      { encoding: "utf8", timeout: 5000 },
    );
    assert.ifError(child.error);
    assert.equal(child.status, 0, `${mode}: ${child.stderr}`);
  }
});
