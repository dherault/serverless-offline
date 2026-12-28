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
