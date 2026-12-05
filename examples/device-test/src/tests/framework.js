import * as assert from "uvu/assert";
import { suite, test } from "../test-framework/registry";

export const framework = suite("测试框架", () => {
    test("assertions", "uvu assertions", () => {
      assert.equal({ value: [1, 2] }, { value: [1, 2] });
      assert.throws(() => { throw new Error("expected error"); });
    });

    test("async", "async execution", async () => {
      const value = await new Promise((resolve) => setTimeout(() => resolve(42), 10));
      assert.is(value, 42);
    });
});
