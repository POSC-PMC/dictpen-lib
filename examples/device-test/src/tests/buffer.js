import * as assert from "uvu/assert";
import { Buffer } from "dictpen-lib/buffer";
import { suite, test } from "../test-framework/registry";

export const bufferTests = suite("Buffer", () => {
  test("buffer-encoding", "Buffer UTF-8 and base64", () => {
    const value = Buffer.from("你好", "utf8");
    assert.is(value.toString("hex"), "e4bda0e5a5bd");
    assert.is(Buffer.from(value.toString("base64"), "base64").toString(), "你好");
    assert.ok(Buffer.isBuffer(value));
  });
});
