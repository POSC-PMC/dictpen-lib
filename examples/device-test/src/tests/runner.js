function displayValue(value) {
  if (value === undefined) return "undefined";
  try {
    const json = JSON.stringify(value);
    return json === undefined ? String(value) : json;
  } catch (error) {
    return String(value);
  }
}

export function createRunner(cases, report, timeout = 5000) {
  let running = false;
  let results = cases.map((test) => ({ id: test.id, name: test.name, status: "pending" }));

  function publish() {
    report({ running, results: results.map((result) => ({ ...result })) });
  }

  function log(event) {
    console.error("[device-test] " + JSON.stringify(event));
  }

  async function run(id) {
    if (running) return false;
    const selected = id === undefined ? cases : cases.filter((test) => test.id === id);
    if (!selected.length) throw new Error("Unknown test: " + id);
    running = true;
    results = results.map((result) =>
      selected.some((test) => test.id === result.id)
        ? { id: result.id, name: result.name, status: "pending" }
        : result,
    );
    publish();
    log({ event: "start", id: id === undefined ? "all" : id });
    let passed = 0;
    let failed = 0;
    for (const test of selected) {
      const index = results.findIndex((result) => result.id === test.id);
      const start = Date.now();
      results[index] = { id: test.id, name: test.name, status: "running" };
      publish();
      let timer;
      let timedOut = false;
      try {
        await Promise.race([
          Promise.resolve().then(test.run),
          new Promise((resolve, reject) => {
            timer = setTimeout(() => {
              timedOut = true;
              reject(new Error("Test timed out"));
            }, timeout);
          }),
        ]);
        passed++;
        results[index] = {
          id: test.id,
          name: test.name,
          status: "passed",
          duration: Date.now() - start,
        };
        log({ event: "pass", name: test.name, duration: results[index].duration });
      } catch (error) {
        failed++;
        const result = {
          id: test.id,
          name: test.name,
          status: timedOut ? "timeout" : "failed",
          duration: Date.now() - start,
          error: String(error),
        };
        if (error && Object.prototype.hasOwnProperty.call(error, "expects"))
          result.expected = displayValue(error.expects);
        if (error && Object.prototype.hasOwnProperty.call(error, "actual"))
          result.actual = displayValue(error.actual);
        if (error && error.stack) result.stack = String(error.stack);
        results[index] = result;
        log({
          event: "fail",
          name: test.name,
          error: result.error,
          status: result.status,
          duration: result.duration,
        });
      } finally {
        clearTimeout(timer);
      }
      publish();
    }
    running = false;
    publish();
    log({ event: "complete", passed, failed });
    return true;
  }

  publish();
  return { run };
}
