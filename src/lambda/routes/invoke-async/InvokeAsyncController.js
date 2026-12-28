import { parseFunctionName } from "../../../utils/index.js"
import { log } from "../../../utils/log.js"

export default class InvokeAsyncController {
  #lambda = null

  constructor(lambda) {
    this.#lambda = lambda
  }

  async invokeAsync(functionNameOrArn, event) {
    const functionName = parseFunctionName(functionNameOrArn)
    const lambdaFunction = this.#lambda.getByFunctionName(functionName)

    lambdaFunction.setEvent(event)

    // don't await result!
    lambdaFunction.runHandler().catch((err) => {
      // NOTE: don't interpolate err, e.g. a Symbol can't be converted to a string
      log.error(`Unhandled Lambda Error during asynchronous invoke of '${functionName}':`, err)
    })

    return {
      StatusCode: 202,
    }
  }
}
