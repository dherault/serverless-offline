import assert from "node:assert"

import getApiKeysValues from "../getApiKeysValues.js"

describe("getApiKeysValues", () => {
  it("should handle objects and strings", () => {
    const result = getApiKeysValues([
      {
        name: "MY_FIRST_KEY_NAME",
        value: "MY_FIRST_KEY_VALUE",
      },
      "MY_SECOND_KEY_VALUE",
    ])
    assert.deepEqual(result, new Set(["MY_FIRST_KEY_VALUE", "MY_SECOND_KEY_VALUE"]))
  })

  it("should handle keys grouped by usage plan", () => {
    const result = getApiKeysValues([
      {
        free: [
          {
            name: "MY_FREE_KEY_NAME",
            value: "MY_FREE_KEY_VALUE",
          },
          {
            value: "MY_SECOND_FREE_KEY_VALUE",
          },
        ],
      },
      {
        paid: [
          {
            name: "MY_PAID_KEY_NAME",
            value: "MY_PAID_KEY_VALUE",
          },
        ],
      },
      {
        value: "MY_UNGROUPED_KEY_VALUE",
      },
    ])
    assert.deepEqual(
      result,
      new Set([
        "MY_FREE_KEY_VALUE",
        "MY_SECOND_FREE_KEY_VALUE",
        "MY_PAID_KEY_VALUE",
        "MY_UNGROUPED_KEY_VALUE",
      ]),
    )
  })

  it("should ignore keys without a value in a usage plan", () => {
    const result = getApiKeysValues([
      {
        free: [
          "MY_FREE_KEY_NAME",
          {
            name: "MY_SECOND_FREE_KEY_NAME",
          },
        ],
      },
      {
        paid: [],
      },
    ])
    assert.deepEqual(result, new Set())
  })
})
