import assert from "node:assert"

import parseFunctionName from "../parseFunctionName.js"

describe("parseFunctionName", () => {
  ;[
    ["my-function", "my-function"],
    ["my-function:v1", "my-function"],
    ["my-function:$LATEST", "my-function"],
    ["123456789012:function:my-function", "my-function"],
    ["123456789012:function:my-function:v1", "my-function"],
    ["arn:aws:lambda:us-west-2:123456789012:function:my-function", "my-function"],
    ["arn:aws:lambda:us-west-2:123456789012:function:my-function:42", "my-function"],
    ["arn:aws-cn:lambda:cn-north-1:123456789012:function:my-function", "my-function"],
    // not the name of a function
    ["arn:aws:sqs:us-west-2:123456789012:my-queue", "arn:aws:sqs:us-west-2:123456789012:my-queue"],
    ["", ""],
  ].forEach(([value, expected]) => {
    it(`should return '${expected}' for '${value}'`, () => {
      assert.strictEqual(parseFunctionName(value), expected)
    })
  })
})
