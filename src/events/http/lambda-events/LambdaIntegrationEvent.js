import { env } from "node:process"

import { log } from "../../../utils/log.js"
import renderVelocityTemplateObject from "./renderVelocityTemplateObject.js"
import VelocityContext from "./VelocityContext.js"

const { parse } = JSON

export default class LambdaIntegrationEvent {
  #request = null

  #requestTemplate = null

  #resourcePath = null

  #stage = null

  constructor(request, stage, requestTemplate, resourcePath) {
    this.#request = request
    this.#requestTemplate = requestTemplate
    this.#resourcePath = resourcePath
    this.#stage = stage
  }

  create() {
    if (env.AUTHORIZER) {
      try {
        const authorizerContext = parse(env.AUTHORIZER)
        if (authorizerContext) {
          this.#request.auth = {
            ...this.#request.auth,
            credentials: {
              authorizer: authorizerContext,
            },
          }
        }
      } catch {
        log.error("Could not parse process.env.AUTHORIZER, make sure it is correct JSON")
      }
    }

    const velocityContext = new VelocityContext(
      this.#request,
      this.#stage,
      this.#request.payload || {},
      this.#resourcePath,
    ).getContext()

    const event = renderVelocityTemplateObject(this.#requestTemplate, velocityContext)

    return event
  }
}
