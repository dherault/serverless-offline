import assert from "node:assert"
import { get } from "node:http"

import Hapi from "@hapi/hapi"

import createAuthScheme from "../createAuthScheme.js"

async function captureEvent(
  payloadVersion,
  path,
  headers = ["Authorization", "test-token"],
  routePath = "/test",
) {
  let event
  const lambda = {
    get: () => ({
      runHandler: async () => ({
        policyDocument: {
          Statement: [{ Effect: "Allow", Resource: event.methodArn ?? event.routeArn }],
        },
        principalId: "test-user",
      }),
      setEvent: (requestEvent) => {
        event = requestEvent
      },
    }),
  }

  const server = Hapi.server({ host: "127.0.0.1", port: 0 })
  server.auth.scheme(
    "request-authorizer",
    createAuthScheme(
      { name: "authorize", payloadVersion, type: "request" },
      { region: "us-east-1", stage: "dev" },
      lambda,
    ),
  )
  server.auth.strategy("authorize", "request-authorizer")
  server.route({
    handler: () => "ok",
    method: "GET",
    options: { auth: "authorize" },
    path: routePath,
  })

  await server.start()
  try {
    const url = new URL(path, server.info.uri)
    const statusCode = await new Promise((resolve, reject) => {
      const request = get(url, { headers: ["Host", url.host, ...headers] }, (response) => {
        response.on("error", reject)
        response.on("end", () => resolve(response.statusCode))
        response.resume()
      })
      request.on("error", reject)
    })

    assert.strictEqual(statusCode, 200)
    return event
  } finally {
    await server.stop()
  }
}

describe("createAuthScheme", () => {
  describe("with a 2.0 request authorizer", () => {
    it("lowercases and joins headers on a request with no query string", async () => {
      const event = await captureEvent("2.0", "/test", [
        "Authorization",
        "test-token",
        "X-Example",
        "one",
        "x-example",
        "two",
      ])

      assert.strictEqual(event.queryStringParameters, null)
      assert.strictEqual(event.rawQueryString, "")
      assert.strictEqual(event.headers.authorization, "test-token")
      assert.strictEqual(event.headers["x-example"], "one,two")
      assert.ok(Object.keys(event.headers).every((name) => name === name.toLowerCase()))
    })

    it("joins repeated query values and preserves both in the raw query string", async () => {
      const event = await captureEvent("2.0", "/test?parameter1=value1&parameter1=value2")

      assert.deepStrictEqual(event.queryStringParameters, { parameter1: "value1,value2" })
      assert.strictEqual(event.rawQueryString, "parameter1=value1&parameter1=value2")
    })

    it("keeps an encoded ampersand in the raw query string", async () => {
      const event = await captureEvent("2.0", "/test?a=x%26y")

      assert.deepStrictEqual(event.queryStringParameters, { a: "x&y" })
      assert.strictEqual(event.rawQueryString, "a=x%26y")
    })

    it("has the cookies of the request", async () => {
      const event = await captureEvent("2.0", "/test", [
        "Authorization",
        "test-token",
        "Cookie",
        "a=1; b=2",
      ])

      assert.deepStrictEqual(event.cookies, ["a=1", "b=2"])
    })

    it("has no cookies when the request has none", async () => {
      const event = await captureEvent("2.0", "/test")

      assert.strictEqual(event.cookies, undefined)
    })
  })

  it("retains header casing, last values and multi-value fields for payload 1.0", async () => {
    const event = await captureEvent("1.0", "/test?parameter1=value1&parameter1=value2", [
      "Authorization",
      "test-token",
      "X-Example",
      "one",
      "X-Example",
      "two",
    ])

    assert.strictEqual(event.headers.Authorization, "test-token")
    assert.strictEqual(event.headers.authorization, undefined)
    assert.strictEqual(event.headers["X-Example"], "two")
    assert.deepStrictEqual(event.multiValueHeaders["X-Example"], ["one", "two"])
    assert.deepStrictEqual(event.queryStringParameters, { parameter1: "value2" })
    assert.deepStrictEqual(event.multiValueQueryStringParameters, {
      parameter1: ["value1", "value2"],
    })
  })

  it("only removes the stage as a whole segment of the path", async () => {
    const withStage = await captureEvent("1.0", "/dev/devices/1", undefined, "/dev/devices/{id}")
    const withoutStage = await captureEvent("1.0", "/devices/1", undefined, "/devices/{id}")

    for (const event of [withStage, withoutStage]) {
      assert.strictEqual(event.resource, "/devices/{id}")
      assert.ok(event.methodArn.endsWith("/dev/GET/devices/{id}"))
    }
  })
})
