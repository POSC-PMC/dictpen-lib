import * as assert from "uvu/assert";
import querystring, { parse, stringify, decode, encode } from "dictpen-lib/querystring";
import { suite, test } from "../test-framework/registry";

export const querystringTests = suite("Querystring", () => {
  test("querystring-parse", "Parse query strings", () => {
    assert.equal(parse("name=hello+world&tag=a&tag=b"), { name: "hello world", tag: ["a", "b"] });
    assert.equal(parse("a:1;b:2", ";", ":", { maxKeys: 1 }), { a: "1" });
    assert.is(parse("x=%ZZ").x, "%ZZ");
    assert.is(parse("x=abc", null, null, { decodeURIComponent: (s) => s.toUpperCase() }).X, "ABC");
  });
  test("querystring-stringify", "Serialize query strings", () => {
    assert.is(stringify({ name: "hello world", tag: ["a", "b"] }), "name=hello%20world&tag=a&tag=b");
    assert.is(stringify({ a: 1, b: true }, ";", ":"), "a:1;b:true");
    assert.is(decode, parse);
    assert.is(encode, stringify);
    assert.is(querystring.parse, parse);
    assert.is(querystring.escape("a b"), "a%20b");
    assert.is(querystring.unescape("a%20b"), "a b");
    assert.is(stringify({ x: "abc" }, null, null, { encodeURIComponent: (s) => s.toUpperCase() }), "X=ABC");
  });
});
