// @ts-check
import * as assert from "uvu/assert";
import helloWorld from "dictpen-lib/helloworld";
import { suite, test } from "../test-framework/registry";

export const helloWorldTests = suite("Hello World", () => {
  test("native", "native helloworld", () => {
    assert.is(helloWorld(), "helloworld target: cvi");
  });
});
