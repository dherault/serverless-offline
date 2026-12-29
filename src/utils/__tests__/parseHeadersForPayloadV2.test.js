import assert from "node:assert"

import parseHeadersForPayloadV2 from "../parseHeadersForPayloadV2.js"

describe("parseHeadersForPayloadV2", () => {
  it("should return null when there are no headers", () => {
    assert.strictEqual(parseHeadersForPayloadV2([]), null)
  })

  it("should lower case the header names", () => {
    assert.deepStrictEqual(parseHeadersForPayloadV2(["Some-Key", "Some Value"]), {
      "some-key": "Some Value",
    })
  })

  it("should join repeated headers with a comma, ignoring the case of the names", () => {
    assert.deepStrictEqual(
      parseHeadersForPayloadV2(["X-Custom", "one", "Other", "value", "x-custom", "two"]),
      { other: "value", "x-custom": "one,two" },
    )
  })

  it("should keep empty values of repeated headers", () => {
    assert.deepStrictEqual(parseHeadersForPayloadV2(["x-custom", "", "x-custom", "two"]), {
      "x-custom": ",two",
    })
  })

  it("should not join repeated cookie headers", () => {
    assert.deepStrictEqual(parseHeadersForPayloadV2(["Cookie", "a=1", "Cookie", "b=2"]), {
      cookie: "b=2",
    })
  })
})
