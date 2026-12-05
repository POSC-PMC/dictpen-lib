import * as assert from "uvu/assert";
import helloWorld from "dictpen-lib/helloworld";
import { createRunner } from "./runner";
export function createDeviceTests(report) {
  return createRunner(
    [
      {
        id: "assertions",
        name: "uvu assertions",
        run() {
          assert.equal({ value: [1, 2] }, { value: [1, 2] });
          assert.throws(() => {
            throw new Error("expected error");
          });
        },
      },
      {
        id: "async",
        name: "async execution",
        async run() {
          const value = await new Promise((resolve) => setTimeout(() => resolve(42), 10));
          assert.is(value, 42);
        },
      },
      {
        id: "native",
        name: "native helloworld",
        run() {
          assert.is(helloWorld(), "helloworld target: cvi");
        },
      },
    ],
    report,
  );
}
