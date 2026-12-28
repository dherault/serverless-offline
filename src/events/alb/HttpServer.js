import { Buffer } from "node:buffer"
import { exit } from "node:process"

import { Server } from "@hapi/hapi"

import {
  createCorsPreResponseHandler,
  detectEncoding,
  generateAlbHapiPath,
  toSafeString,
} from "../../utils/index.js"
import { log } from "../../utils/log.js"
import logRoutes from "../../utils/logRoutes.js"
import LambdaAlbRequestEvent from "./lambda-events/LambdaAlbRequestEvent.js"
import matchAlbConditions, { matchAlbPath } from "./matchAlbConditions.js"

const { stringify } = JSON
const { entries } = Object

export default class HttpServer {
  #lambda = null

  #options = null

  // the rules of the alb listener
  #rules = []

  #serverless = null

  #server = null

  #terminalInfo = []

  constructor(serverless, options, lambda) {
    this.#serverless = serverless
    this.#options = options
    this.#lambda = lambda
  }

  async createServer() {
    const { host, albPort } = this.#options

    const serverOptions = {
      host,
      port: albPort,
      router: {
        // allows for paths with trailing slashes to be the same as without
        // e.g. : /my-path is the same as /my-path/
        stripTrailingSlash: true,
      },
    }

    this.#server = new Server(serverOptions)

    this.#server.ext("onPreResponse", createCorsPreResponseHandler(this.#serverless))

    // an alb listener evaluates its rules for every request, regardless of how
    // specific their paths are. That's why there is only one hapi route.
    this.#server.route({
      handler: this.#createHapiHandler(),
      method: "*",
      options: {
        // maxBytes: Increase request size from 1MB default limit to 10MB.
        // Cf AWS API GW payload limits.
        payload: {
          maxBytes: 1024 * 1024 * 10,
          parse: false,
        },
        response: {
          emptyStatusCode: 200,
        },
      },
      path: "/{proxy*}",
    })
  }

  async start() {
    const { albPort, host, httpsProtocol } = this.#options

    try {
      await this.#server.start()
    } catch (err) {
      log.error(
        `Unexpected error while starting serverless-offline alb server on port ${albPort}:`,
        err,
      )
      exit(1)
    }

    // TODO move the following block
    const server = `${httpsProtocol ? "https" : "http"}://${host}:${albPort}`

    log.notice(`ALB Server ready: ${server} 🚀`)
  }

  stop(timeout) {
    return this.#server.stop({
      timeout,
    })
  }

  get server() {
    return this.#server.listener
  }

  // an alb listener evaluates its rules in priority order, lowest priority
  // value first, and forwards the request to the first rule matching all of
  // its conditions
  #resolveRule(request) {
    // hapi serves a HEAD request with a GET route
    const methods = ["ANY", request.method.toUpperCase()]

    if (request.method === "head") {
      methods.push("GET")
    }

    const requestPaths = [request.path]

    // hapi strips a trailing slash, '/foo/*' has to match '/foo/' nevertheless,
    // but not '/foo'. The root is always '/', also if it is e.g. '/dev' here.
    const [root] = this.#paths({ path: "/" })
    const isRoot = root === request.path || root === `${request.path}/`

    if (request.path !== "/" && (isRoot || request.raw.req.url.split("?")[0].endsWith("/"))) {
      requestPaths.push(`${request.path}/`)
    }

    return this.#rules
      .toSorted(
        (ruleA, ruleB) =>
          (ruleA.priority ?? Number.MAX_SAFE_INTEGER) - (ruleB.priority ?? Number.MAX_SAFE_INTEGER),
      )
      .find(
        (rule) =>
          rule.methods.some((method) => methods.includes(method)) &&
          rule.paths.some((path) =>
            requestPaths.some((requestPath) => matchAlbPath(path, requestPath)),
          ) &&
          matchAlbConditions(rule.conditions, request),
      )
  }

  #createHapiHandler() {
    const stage = this.#options.stage || this.#serverless.service.provider.stage

    return async (request, h) => {
      const method = request.method.toUpperCase()
      const requestPath = this.#options.noPrependStageInUrl
        ? request.path
        : request.path.slice(`/${stage}`.length)

      // Payload processing
      const encoding = detectEncoding(request)

      request.payload = request.payload && request.payload.toString(encoding)
      request.rawPayload = request.payload

      const response = h.response()

      const rule = this.#resolveRule(request)

      if (!rule) {
        // Incoming request message
        log.notice()

        log.notice()
        log.notice(
          `${method} ${request.path} — no alb listener rule matched the conditions of the request`,
        )

        response.statusCode = 404
        response.source = { message: "Not Found" }

        return response
      }

      const { functionKey } = rule

      // Incoming request message
      log.notice()

      log.notice()
      log.notice(`${method} ${request.path} (λ: ${functionKey})`)

      let event = {}
      try {
        event = new LambdaAlbRequestEvent(request, requestPath).create()
      } catch (err) {
        return this.#reply502(response, ``, err)
      }

      log.debug("event:", event)

      const lambdaFunction = this.#lambda.get(functionKey)

      lambdaFunction.setEvent(event)

      let result
      let err

      // NOTE: a handler might reject with a falsy value, e.g. throw null
      let failed = false

      try {
        result = await lambdaFunction.runHandler()
      } catch (_err) {
        err = _err
        failed = true
      }

      log.debug("_____ HANDLER RESOLVED _____")

      // Failure handling
      let errorStatusCode = "502"

      if (failed) {
        const errorMessage = toSafeString(err?.message || err)

        const found = errorMessage.match(/\[(\d{3})]/)

        if (found && found.length > 1) {
          ;[, errorStatusCode] = found
        } else {
          errorStatusCode = "502"
        }

        // Mocks Lambda errors
        result = {
          errorMessage,
          errorType: err?.constructor?.name ?? typeof err,
          stackTrace: this.#getArrayStackTrace(err?.stack),
        }

        log.error(errorMessage)
      }

      let statusCode = 200

      if (result && !result.errorType) {
        statusCode = result.statusCode || 200
      } else if (failed) {
        statusCode = errorStatusCode || 502
      } else {
        statusCode = 502
      }

      response.statusCode = statusCode

      const headers = {}

      if (result && result.headers) {
        entries(result.headers).forEach(([headerKey, headerValue]) => {
          headers[headerKey] = (headers[headerKey] || []).concat(headerValue)
        })
      }

      if (result && result.multiValueHeaders) {
        entries(result.multiValueHeaders).forEach(([headerKey, headerValue]) => {
          headers[headerKey] = (headers[headerKey] || []).concat(headerValue)
        })
      }

      log.debug("headers:", headers)

      response.header("Content-Type", "application/json", {
        duplicate: false,
        override: false,
      })

      response.headers = headers

      if (typeof result === "string") {
        response.source = stringify(result)
      } else if (result && result.body !== undefined) {
        if (result.isBase64Encoded) {
          response.encoding = "binary"
          response.source = Buffer.from(result.body, "base64")
          response.variety = "buffer"
        } else {
          if (result && result.body && typeof result.body !== "string") {
            // FIXME TODO we should probably just write to console instead of returning a payload
            return this.#reply502(
              response,
              "According to the API Gateway specs, the body content must be stringified. Check your Lambda response and make sure you are invoking JSON.stringify(YOUR_CONTENT) on your body object",
              {},
            )
          }
          response.source = result.body
        }
      }

      return response
    }
  }

  createRoutes(functionKey, albEvent) {
    const conditions = albEvent.conditions ?? {}

    let methods = ["ANY"]
    if (conditions.method != null && [conditions.method].flat().length > 0) {
      methods = [conditions.method].flat().map((m) => m.toUpperCase())
    }
    methods = methods.includes("ANY") ? ["ANY"] : methods

    const stage = this.#options.stage || this.#serverless.service.provider.stage
    const { host, albPort, httpsProtocol } = this.#options
    const server = `${httpsProtocol ? "https" : "http"}://${host}:${albPort}`

    if (conditions.ip) {
      log.warning(
        `alb event of function '${functionKey}' uses an 'ip' condition, which is not evaluated by serverless-offline`,
      )
    }

    const paths = this.#paths(conditions)

    this.#rules.push({
      conditions,
      functionKey,
      methods,
      paths,
      priority: albEvent.priority,
    })

    paths.forEach((path) => {
      methods.forEach((method) => {
        this.#terminalInfo.push({
          invokePath: `/2015-03-31/functions/${functionKey}/invocations`,
          method,
          path,
          server,
          stage: this.#options.noPrependStageInUrl ? null : stage,
        })
      })
    })
  }

  #paths(conditions) {
    const paths = conditions.path == null ? [] : [conditions.path].flat()

    // without a path condition the rule matches every path
    return (paths.length === 0 ? ["/*"] : paths).map((path) =>
      generateAlbHapiPath(path, this.#options, this.#serverless),
    )
  }

  #replyError(statusCode, response, message, error) {
    log.notice(message)

    log.error(error)

    response.header("Content-Type", "application/json")

    response.statusCode = statusCode
    response.source = {
      errorMessage: message,
      errorType: error.constructor.name,
      offlineInfo:
        "If you believe this is an issue with serverless-offline please submit it, thanks. https://github.com/dherault/serverless-offline/issues",
      stackTrace: this.#getArrayStackTrace(error.stack),
    }

    return response
  }

  #reply502(response, message, error) {
    // APIG replies 502 by default on failures;
    return this.#replyError(502, response, message, error)
  }

  #getArrayStackTrace(stack) {
    if (!stack) return null

    const splittedStack = stack.split("\n")

    return splittedStack
      .slice(
        0,
        splittedStack.findIndex((item) => item.match(/server.route.handler.LambdaContext/)),
      )
      .map((line) => line.trim())
  }

  writeRoutesTerminal() {
    logRoutes(this.#terminalInfo)
  }
}
