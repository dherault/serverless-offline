import assert from "node:assert"

import parseCookiesForPayloadV2 from "../parseCookiesForPayloadV2.js"

describe("parseCookiesForPayloadV2", () => {
  it("should return undefined when there is no cookie header", () => {
    assert.strictEqual(parseCookiesForPayloadV2(undefined), undefined)
  })

  it("should return undefined when the cookie header has no cookies", () => {
    assert.strictEqual(parseCookiesForPayloadV2(" ; "), undefined)
  })

  it("should split and trim the cookies", () => {
    assert.deepStrictEqual(parseCookiesForPayloadV2("a=1; b=2;c=3;"), ["a=1", "b=2", "c=3"])
  })
})
