import assert from "node:assert/strict";
import { it } from "node:test";
import { escapeDeep, safeUrl } from "./escape";

it("escapes strings at any depth and leaves other values alone", () => {
  assert.deepEqual(escapeDeep({ a: '<img src="x">', b: [{ c: "S&P" }], n: 1.5, z: null }), {
    a: "&lt;img src=&quot;x&quot;&gt;", b: [{ c: "S&amp;P" }], n: 1.5, z: null,
  });
});
it("only lets web links through", () => {
  assert.equal(safeUrl("https://a.com/x?y=1"), "https://a.com/x?y=1");
  assert.equal(safeUrl("javascript:alert(1)"), "#");
});
