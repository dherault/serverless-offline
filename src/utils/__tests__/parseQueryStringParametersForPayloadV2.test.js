import assert from "node:assert"

import { BASE_URL_PLACEHOLDER } from "../../config/index.js"
import parseQueryStringParametersForPayloadV2 from "../parseQueryStringParametersForPayloadV2.js"
// uses the same tests as parseMultiValueQueryStringParameters
import tests from "./parseMultiValueQueryStringParameters.test.js"

describe("parseQueryStringParametersForPayloadV2", () => {
  tests.forEach(({ description, expected, expectedV2, param }) => {
    const url = `/foo?${param}`
    const { searchParams } = new URL(url, BASE_URL_PLACEHOLDER)

    it(`should return ${description}`, () => {
      const result = parseQueryStringParametersForPayloadV2(searchParams)
      if (expectedV2) {
        assert.deepEqual(result, expectedV2)
      } else {
        assert.deepEqual(result, expected)
      }
    })
  })

  it("should keep an empty first value of a repeated key", () => {
    const { searchParams } = new URL("/foo?a=&a=1", BASE_URL_PLACEHOLDER)

    assert.deepEqual(parseQueryStringParametersForPayloadV2(searchParams), { a: ",1" })
  })

  it("should accept keys named like a member of Object.prototype", () => {
    const { searchParams } = new URL("/foo?constructor=x", BASE_URL_PLACEHOLDER)

    assert.deepEqual(parseQueryStringParametersForPayloadV2(searchParams), { constructor: "x" })
  })
})
