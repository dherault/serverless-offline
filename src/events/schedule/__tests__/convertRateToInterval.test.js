import assert from "node:assert"

import convertRateToInterval from "../convertRateToInterval.js"

describe("convertRateToInterval", () => {
  //
  ;[
    { expected: null, expression: "rate(1 minute)" },
    { expected: null, expression: "rate(15 minutes)" },
    { expected: null, expression: "rate(60 minutes)" },
    { expected: 45 * 60, expression: "rate(45 minutes)" },
    { expected: 90 * 60, expression: "rate(90 minutes)" },
    { expected: null, expression: "rate(1 hour)" },
    { expected: null, expression: "rate(24 hours)" },
    { expected: 5 * 60 * 60, expression: "rate(5 hours)" },
    { expected: 48 * 60 * 60, expression: "rate(48 hours)" },
    { expected: null, expression: "rate(1 day)" },
    { expected: 7 * 24 * 60 * 60, expression: "rate(7 days)" },
    { expected: null, expression: "rate(0 minutes)" },
    { expected: null, expression: "rate(5 seconds)" },
    { expected: null, expression: "cron(0 12 * * ? *)" },
  ].forEach(({ expected, expression }) => {
    it(`should return ${expected} for ${expression}`, () => {
      assert.strictEqual(convertRateToInterval(expression), expected)
    })
  })
})
