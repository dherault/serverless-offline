import { parseFunctionName, toSafeString } from "../../../utils/index.js"
import { log } from "../../../utils/log.js"

const { stringify } = JSON

// based on the error response of the AWS Lambda Node.js runtime, see:
// https://github.com/aws/aws-lambda-nodejs-runtime-interface-client/blob/main/src/Errors.js
function toErrorPayload(err) {
  if (err instanceof Error) {
    return {
      errorMessage: err.message,
      errorType: err.name,
      trace: err.stack ? err.stack.split("\n") : [],
    }
  }

  // e.g. callback("foo")
  return {
    errorMessage: toSafeString(err),
    errorType: typeof err,
    trace: [],
  }
}

export default class InvocationsController {
  #lambda = null

  constructor(lambda) {
    this.#lambda = lambda
  }

  async invoke(functionNameOrArn, invocationType, event, clientContext) {
    const functionName = parseFunctionName(functionNameOrArn)

    // Reject gracefully if functionName does not exist
    const functionNames = this.#lambda.listFunctionNames()
    if (functionNames.length === 0 || !functionNames.includes(functionName)) {
      log.error(
        `Attempt to invoke function '${functionNameOrArn}' failed. Function does not exist.`,
      )
      // Conforms to the actual response from AWS Lambda when invoking a non-existent
      // function. Details on the error are provided in the Payload.Message key
      return {
        FunctionError: "ResourceNotFoundException",
        Payload: {
          Message: `Function not found: ${functionNameOrArn}`,
          Type: "User",
        },
        StatusCode: 404,
      }
    }

    const lambdaFunction = this.#lambda.getByFunctionName(functionName)

    lambdaFunction.setClientContext(clientContext)
    lambdaFunction.setEvent(event)

    if (invocationType === "Event") {
      // don't await result!
      lambdaFunction.runHandler().catch((err) => {
        // NOTE: don't interpolate err, e.g. a Symbol can't be converted to a string
        log.error(`Unhandled Lambda Error during asynchronous invoke of '${functionName}':`, err)
      })
      return {
        Payload: "",
        StatusCode: 202,
      }
    }

    if (!invocationType || invocationType === "RequestResponse") {
      let result

      try {
        result = await lambdaFunction.runHandler()
      } catch (err) {
        log.error(`Unhandled Lambda Error during invoke of '${functionName}':`, err)
        // In most circumstances this is the correct error type/structure.
        // The API returns a StreamingBody with status code of 200
        // that eventually spits out the error and stack trace.
        // When the request is synchronous, aws-sdk should buffer
        // the whole error stream, however this has not been validated.
        return {
          Payload: toErrorPayload(err),
          StatusCode: 200,
          UnhandledError: true,
        }
        // TODO: Additional pre and post-handler validation can expose
        // the following error types:
        // RequestTooLargeException, InvalidParameterValueException,
        // and whatever response is thrown when the response is too large.
      }

      // Checking if the result of the Lambda Invoke is a primitive string to wrap it. this is for future post-processing such as Step Functions Tasks
      if (typeof result === "string") {
        result = stringify(result)
      }

      // The Lambda runtime responds with null when the handler returns nothing,
      // while Hapi would send an empty body, which isn't valid JSON
      if (result === undefined || result === null) {
        result = "null"
      }

      // result is actually the Payload.
      // So return in a standard structure so Hapi can
      // respond with the correct status codes
      return {
        Payload: result,
        StatusCode: 200,
      }
    }

    // TODO FIXME
    const errMsg = `invocationType: '${invocationType}' not supported by serverless-offline`

    log.error(errMsg)

    return {
      FunctionError: "InvalidParameterValueException",
      Payload: {
        Message: errMsg,
        Type: "User",
      },
      StatusCode: 400,
    }
  }
}
