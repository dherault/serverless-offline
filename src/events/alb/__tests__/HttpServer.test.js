import assert from "node:assert"
import { Buffer } from "node:buffer"
import { gzipSync } from "node:zlib"

import AlbEventDefinition from "../AlbEventDefinition.js"
import HttpServer from "../HttpServer.js"

function createLambda(runHandler) {
  return {
    get() {
      let event

      return {
        runHandler: () => runHandler(event),
        setEvent(_event) {
          event = _event
        },
      }
    },
  }
}

describe("ALB HttpServer", () => {
  let httpServer

  afterEach(async () => {
    await httpServer.stop(0)
  })

  async function startServer(runHandler) {
    httpServer = new HttpServer(
      {
        service: {
          provider: {
            stage: "dev",
          },
        },
      },
      {
        // any free port
        albPort: 0,
        host: "localhost",
        noPrependStageInUrl: true,
      },
      createLambda(runHandler),
    )

    await httpServer.createServer()

    httpServer.createRoutes(
      "foo",
      new AlbEventDefinition({
        conditions: {
          path: "/foo",
        },
        listenerArn: "arn:aws:elasticloadbalancing:us-east-1:12345:listener",
        priority: 1,
      }),
    )

    await httpServer.start()

    return `http://localhost:${httpServer.server.address().port}`
  }

  it("should return the response of the handler", async () => {
    const url = await startServer(async () => ({
      body: "foo",
      statusCode: 201,
    }))

    const response = await fetch(`${url}/foo`)

    assert.strictEqual(response.status, 201)
    assert.strictEqual(await response.text(), "foo")
  })

  it("should return 502 when the handler rejects with a value which can't be converted to a string", async () => {
    const url = await startServer(() => Promise.reject(Object.create(null)))

    const response = await fetch(`${url}/foo`)

    assert.strictEqual(response.status, 502)
  })

  describe("rules", () => {
    async function startServerWithRules(rules) {
      httpServer = new HttpServer(
        { service: { provider: { stage: "dev" } } },
        { albPort: 0, host: "localhost" },
        {
          get: (functionKey) => ({
            runHandler: async () => ({ body: functionKey, statusCode: 200 }),
            setEvent() {},
          }),
        },
      )

      await httpServer.createServer()

      rules.forEach(([functionKey, priority, conditions]) => {
        httpServer.createRoutes(
          functionKey,
          new AlbEventDefinition({
            conditions,
            listenerArn: "arn:aws:elasticloadbalancing:us-east-1:12345:listener",
            priority,
          }),
        )
      })

      await httpServer.start()

      return `http://localhost:${httpServer.server.address().port}/dev`
    }

    it("should match several path segments with a wildcard", async () => {
      const url = await startServerWithRules([["api", 1, { path: "/api/*" }]])

      const response = await fetch(`${url}/api/users/1`)

      assert.strictEqual(await response.text(), "api")
    })

    it("should support a question mark in a path", async () => {
      const url = await startServerWithRules([["api", 1, { path: "/api/v?/*" }]])

      const response1 = await fetch(`${url}/api/v1/foo`)
      const response2 = await fetch(`${url}/api/v12/foo`)

      assert.strictEqual(await response1.text(), "api")
      assert.strictEqual(response2.status, 404)
    })

    it("should prefer the rule with the lowest priority value to a more specific path", async () => {
      const url = await startServerWithRules([
        ["specific", 2, { path: "/api/users" }],
        ["wildcard", 1, { path: "/api/*" }],
      ])

      const response = await fetch(`${url}/api/users`)

      assert.strictEqual(await response.text(), "wildcard")
    })

    it("should only match a wildcard after a slash if the request has the slash", async () => {
      const url = await startServerWithRules([
        ["wildcard", 1, { path: "/foo/*" }],
        ["exact", 2, { path: "/foo" }],
      ])

      const [exact, exactWithQuery, slash, slashWithQuery] = await Promise.all([
        fetch(`${url}/foo`),
        fetch(`${url}/foo?bar=/`),
        fetch(`${url}/foo/`),
        fetch(`${url}/foo/?bar=baz`),
      ])

      assert.strictEqual(await exact.text(), "exact")
      assert.strictEqual(await exactWithQuery.text(), "exact")
      assert.strictEqual(await slash.text(), "wildcard")
      assert.strictEqual(await slashWithQuery.text(), "wildcard")
    })

    it("should match the root without a trailing slash", async () => {
      const url = await startServerWithRules([["default", 1, {}]])

      const response = await fetch(url)

      assert.strictEqual(await response.text(), "default")
    })

    it("should fall through to a rule with another path", async () => {
      const url = await startServerWithRules([
        ["png", 1, { path: "/img/*.png" }],
        ["post", 2, { method: "POST", path: "/img/*" }],
        ["default", 3, {}],
      ])

      const [png, jpg, postJpg] = await Promise.all([
        fetch(`${url}/img/a/b.png`),
        fetch(`${url}/img/a/b.jpg`),
        fetch(`${url}/img/a/b.jpg`, { method: "POST" }),
      ])

      assert.strictEqual(await png.text(), "png")
      assert.strictEqual(await jpg.text(), "default")
      assert.strictEqual(await postJpg.text(), "post")
    })

    it("should return 404 without a matching rule", async () => {
      const url = await startServerWithRules([["foo", 1, { method: "GET", path: "/foo" }]])

      const [path, method, head] = await Promise.all([
        fetch(`${url}/bar`),
        fetch(`${url}/foo`, { method: "POST" }),
        fetch(`${url}/foo`, { method: "HEAD" }),
      ])

      assert.strictEqual(path.status, 404)
      assert.strictEqual(method.status, 404)
      assert.strictEqual(head.status, 200)
    })
  })

  it("should return 502 when the handler rejects with a falsy value", async () => {
    // oxlint-disable-next-line prefer-promise-reject-errors
    const url = await startServer(() => Promise.reject(null))

    const response = await fetch(`${url}/foo`)

    assert.strictEqual(response.status, 502)
  })

  describe("request body", () => {
    // not valid UTF-8
    const binary = Buffer.from("89504e47ff00", "hex")

    async function getEvent(body, headers) {
      const url = await startServer(async (event) => ({
        body: JSON.stringify(event),
        statusCode: 200,
      }))

      const response = await fetch(`${url}/foo`, { body, headers, method: "POST" })

      return response.json()
    }

    ;[
      "application/javascript",
      "application/json",
      "application/json; charset=utf-8",
      "application/xml",
      "text/plain",
    ].forEach((contentType) => {
      it(`should pass on a ${contentType} body as it is`, async () => {
        const event = await getEvent('{"foo":"bär"}', { "Content-Type": contentType })

        assert.strictEqual(event.body, '{"foo":"bär"}')
        assert.strictEqual(event.isBase64Encoded, false)
      })
    })
    ;[
      "application/octet-stream",
      "application/x-www-form-urlencoded",
      "image/png",
      "multipart/form-data; boundary=foo",
    ].forEach((contentType) => {
      it(`should base64 encode a ${contentType} body`, async () => {
        const event = await getEvent(binary, { "Content-Type": contentType })

        assert.strictEqual(event.body, binary.toString("base64"))
        assert.strictEqual(event.isBase64Encoded, true)
      })
    })

    it("should base64 encode a compressed body", async () => {
      const body = gzipSync('{"foo":"bar"}')
      const event = await getEvent(body, {
        "Content-Encoding": "gzip",
        "Content-Type": "application/json",
      })

      assert.strictEqual(event.body, body.toString("base64"))
      assert.strictEqual(event.isBase64Encoded, true)
    })

    it("should not base64 encode an empty body", async () => {
      const event = await getEvent("", { "Content-Type": "image/png" })

      assert.strictEqual(event.body, "")
      assert.strictEqual(event.isBase64Encoded, false)
    })
  })
})
