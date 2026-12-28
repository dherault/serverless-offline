import assert from "node:assert"
import { Buffer } from "node:buffer"

import VelocityContext from "../../src/events/http/lambda-events/VelocityContext.js"

const fakeRequest = {
  headers: {},
  info: {},
  method: "post",
  raw: {
    req: {
      rawHeaders: null,
    },
  },
  route: {},
}

describe("#urlDecode", () => {
  it("should decode url query parameters", () => {
    const velocity = new VelocityContext(fakeRequest, "dev", {}).getContext()

    const tests = [
      ["%3E%2C%2F%3F%3A%3B%27%22%5B%5D%5C%7B%7D%7C", String.raw`>,/?:;'"[]\{}|`],
      ["%20%21%40%23%24%25%5E%26%2A%28%29%2B%3D%60%3C", " !@#$%^&*()+=`<"],
      ["%D0%80%D0%81%D0%82%D0%83%D0%84%D0%85%D0%86%D0%87%D0%88", "ЀЁЂЃЄЅІЇЈ"],
      ["Rock%2b%26%2bRoll", "Rock+&+Roll"],
      ["Rock%20%26%20Roll", "Rock & Roll"],
      ["Rock+%26+Roll", "Rock & Roll"],
    ]

    tests.forEach((test) => {
      const [key, value] = test
      assert.strictEqual(velocity.util.urlDecode(key), value)
    })
  })
})

describe("#urlEncode", () => {
  ;[
    ['{"a":"b c"}', "%7B%22a%22%3A%22b+c%22%7D"],
    ["a=1&b=2+3", "a%3D1%26b%3D2%2B3"],
    ["https://example.com/?q#h", "https%3A%2F%2Fexample.com%2F%3Fq%23h"],
    ["é€", "%C3%A9%E2%82%AC"],
    ["a-b_c.d*e", "a-b_c.d*e"],
    ["", ""],
  ].forEach(([value, expected]) => {
    it(`should encode '${value}' as application/x-www-form-urlencoded`, () => {
      const { util } = new VelocityContext(fakeRequest, "dev", {}).getContext()

      assert.strictEqual(util.urlEncode(value), expected)
      assert.strictEqual(util.urlDecode(expected), value)
    })
  })
})

describe("#base64Encode and #base64Decode", () => {
  ;[
    ["foo", "Zm9v"],
    ["é", "w6k="],
    ["10 €", "MTAg4oKs"],
    ["😀", "8J+YgA=="],
  ].forEach(([value, expected]) => {
    it(`should encode and decode '${value}' as utf-8`, () => {
      const { util } = new VelocityContext(fakeRequest, "dev", {}).getContext()

      assert.strictEqual(util.base64Encode(value), expected)
      assert.strictEqual(util.base64Decode(expected), value)
    })
  })

  it("should keep the bytes of a binary payload", () => {
    const base64 = "/9j/4AAQgIH+"
    const payload = Buffer.from(base64, "base64").toString("binary")
    const { input, util } = new VelocityContext(
      { ...fakeRequest, headers: { "content-type": "application/octet-stream" } },
      "dev",
      payload,
    ).getContext()

    assert.strictEqual(util.base64Encode(input.body), base64)
    assert.strictEqual(util.base64Decode(base64), payload)
  })
})
