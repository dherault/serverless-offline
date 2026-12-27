import crypto from "node:crypto"
import { mkdir, readFile, rm, writeFile } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import { performance } from "node:perf_hooks"
import process from "node:process"
import { setTimeout } from "node:timers/promises"

import jszip from "jszip"

import {
  DEFAULT_LAMBDA_ARCHITECTURE,
  DEFAULT_LAMBDA_MEMORY_SIZE,
  DEFAULT_LAMBDA_RUNTIME,
  DEFAULT_LAMBDA_TIMEOUT,
  supportedRuntimes,
} from "../config/index.js"
import { LambdaTimeoutError } from "../errors/index.js"
import { log } from "../utils/log.js"
import renderIntrinsicFunction from "../utils/renderIntrinsicFunction.js"
import HandlerRunner from "./handler-runner/index.js"
import LambdaContext from "./LambdaContext.js"

const { ceil } = Math
const { entries, fromEntries } = Object

export default class LambdaFunction {
  #artifact = null

  #clientContext = null

  #codeDir = null

  #event = null

  #executionTimeEnded = null

  #executionTimeStarted = null

  #functionKey = null

  #functionName = null

  #handler = null

  #handlerRunner = null

  #idleTimeStarted = null

  #initialized = false

  #lambdaContext = null

  #lambdaDir = null

  #memorySize = null

  #noTimeout = null

  #region = null

  #runtime = null

  #architecture = null

  #status = "IDLE" // can be 'BUSY' or 'IDLE'

  #timeout = null

  constructor(functionKey, functionDefinition, serverless, options) {
    const {
      service,
      config: { serverlessPath, servicePath },
      service: { provider, package: servicePackage = {} },
      serviceDir,
    } = serverless

    // TEMP options.location, for compatibility with serverless-webpack:
    // https://github.com/dherault/serverless-offline/issues/787
    // TODO FIXME look into better way to work with serverless-webpack
    const servicepath = resolve(servicePath, options.location ?? "")

    const { handler, name, package: functionPackage = {} } = functionDefinition

    // this._executionTimeout = null
    this.#functionKey = functionKey
    this.#functionName = name
    this.#handler = handler

    this.#memorySize =
      functionDefinition.memorySize ?? provider.memorySize ?? DEFAULT_LAMBDA_MEMORY_SIZE

    this.#noTimeout = options.noTimeout

    this.#region = provider.region

    this.#runtime = functionDefinition.runtime ?? provider.runtime ?? DEFAULT_LAMBDA_RUNTIME
    this.#architecture =
      functionDefinition.architecture ?? provider.architecture ?? DEFAULT_LAMBDA_ARCHITECTURE

    this.#timeout =
      (functionDefinition.timeout ?? provider.timeout ?? DEFAULT_LAMBDA_TIMEOUT) * 1000

    this.#verifySupportedRuntime()

    const env = {
      ...(options.localEnvironment
        ? process.env
        : // we always copy all AWS_xxxx environment variables over from local env
          fromEntries(entries(process.env).filter(([key]) => key.startsWith("AWS_")))),
      ...this.#getAwsEnvVars(),
      ...renderIntrinsicFunction(provider.environment),
      ...renderIntrinsicFunction(functionDefinition.environment),
      IS_OFFLINE: "true",
    }

    this.#artifact = functionDefinition.package?.artifact

    if (!this.#artifact) {
      this.#artifact = service.package?.artifact
    }

    if (this.#artifact) {
      // lambda directory contains code and layers
      this.#lambdaDir = join(
        servicepath,
        ".serverless-offline",
        "services",
        service.service,
        functionKey,
        crypto.randomUUID(),
      )
    }

    this.#codeDir = this.#lambdaDir ? resolve(this.#lambdaDir, "code") : servicepath

    // TEMP
    const funOptions = {
      architecture: this.#architecture,
      codeDir: this.#codeDir,
      functionKey,
      functionName: name,
      functionPackage: functionPackage.artifact
        ? resolve(servicepath, functionPackage.artifact)
        : undefined,
      handler,
      layers: functionDefinition.layers || [],
      localLayersRoot: serviceDir ?? servicePath,
      provider,
      runtime: this.#runtime,
      serverlessPath,
      servicePackage: servicePackage.artifact
        ? resolve(servicepath, servicePackage.artifact)
        : undefined,
      servicePath: servicepath,
      timeout: this.#timeout,
    }

    this.#handlerRunner = new HandlerRunner(funOptions, options, env)
    this.#lambdaContext = new LambdaContext(name, this.#memorySize)
  }

  #startExecutionTimer() {
    this.#executionTimeStarted = performance.now()
    // this._executionTimeout = this.#executionTimeStarted + this.#timeout * 1000
  }

  #stopExecutionTimer() {
    this.#executionTimeEnded = performance.now()
  }

  #startIdleTimer() {
    this.#idleTimeStarted = performance.now()
  }

  #verifySupportedRuntime() {
    // print message but keep working (don't error out or exit process)
    if (!supportedRuntimes.has(this.#runtime)) {
      log.warning()
      log.warning(
        `Warning: found unsupported runtime '${this.#runtime}' for function '${this.#functionKey}'`,
      )
    }
  }

  // based on:
  // https://github.com/serverless/serverless/blob/v1.50.0/lib/plugins/aws/invokeLocal/index.js#L108
  #getAwsEnvVars() {
    return {
      _HANDLER: this.#handler,
      AWS_DEFAULT_REGION: this.#region,
      AWS_LAMBDA_FUNCTION_MEMORY_SIZE: this.#memorySize,
      AWS_LAMBDA_FUNCTION_NAME: this.#functionName,
      AWS_LAMBDA_FUNCTION_VERSION: "$LATEST",
      // https://github.com/serverless/serverless/blob/v1.50.0/lib/plugins/aws/lib/naming.js#L123
      AWS_LAMBDA_LOG_GROUP_NAME: `/aws/lambda/${this.#functionName}`,
      AWS_LAMBDA_LOG_STREAM_NAME: "2016/12/02/[$LATEST]f77ff5e4026c45bda9a9ebcec6bc9cad",
      AWS_REGION: this.#region,
      LAMBDA_RUNTIME_DIR: "/var/runtime",
      LAMBDA_TASK_ROOT: "/var/task",
      LANG: "en_US.UTF-8",
      LD_LIBRARY_PATH:
        "/usr/local/lib64/node-v4.3.x/lib:/lib64:/usr/lib64:/var/runtime:/var/runtime/lib:/var/task:/var/task/lib:/opt/lib",
      NODE_PATH: "/var/runtime:/var/task:/var/runtime/node_modules",
    }
  }

  setClientContext(clientContext) {
    this.#clientContext = clientContext
  }

  setEvent(event) {
    this.#event = event
  }

  // () => Promise<void>
  async cleanup() {
    // TODO console.log('lambda cleanup')
    await this.#handlerRunner.cleanup()
    if (this.#lambdaDir) {
      await rm(this.#lambdaDir, { force: true, recursive: true })
    }
  }

  #executionTimeInMillis() {
    return this.#executionTimeEnded - this.#executionTimeStarted
  }

  // round up to the nearest ms
  #billedExecutionTimeInMillis() {
    return ceil(this.#executionTimeEnded - this.#executionTimeStarted)
  }

  // extractArtifact, loosely based on:
  // https://github.com/serverless/serverless/blob/v1.57.0/lib/plugins/aws/invokeLocal/index.js#L312
  async #extractArtifact() {
    if (!this.#artifact) {
      return
    }

    await rm(this.#codeDir, { force: true, recursive: true })
    await mkdir(this.#codeDir, { recursive: true })

    const data = await readFile(this.#artifact)
    const zip = await jszip.loadAsync(data)

    // Bound the number of open files when extracting large archives such as Java packages.
    const files = entries(zip.files)
    const batchSize = 32
    for (let offset = 0; offset < files.length; offset += batchSize) {
      const batch = files.slice(offset, offset + batchSize)
      // oxlint-disable-next-line no-await-in-loop
      await Promise.all(
        batch.map(async ([filename, jsZipObj]) => {
          if (filename.endsWith("/")) {
            return undefined
          }
          const fileData = await jsZipObj.async("nodebuffer")
          await mkdir(join(this.#codeDir, dirname(filename)), { recursive: true })
          return writeFile(join(this.#codeDir, filename), fileData, {
            mode: jsZipObj.unixPermissions,
          })
        }),
      )
    }
  }

  async #initialize() {
    await this.#extractArtifact()
    this.#initialized = true
  }

  get idleTimeInMillis() {
    return performance.now() - this.#idleTimeStarted
  }

  get functionName() {
    return this.#functionName
  }

  get status() {
    return this.#status
  }

  async #timeoutAndTerminate(signal) {
    await setTimeout(this.#timeout, undefined, { signal })

    throw new LambdaTimeoutError("[504] - Lambda timeout.")
  }

  async runHandler() {
    this.#status = "BUSY"

    // the client context only applies to the invocation it was set for,
    // the instance might be reused by an invocation which doesn't set one
    const clientContext = this.#clientContext
    this.#clientContext = null

    // cancels the timeout timer once the invocation settled
    const abortController = new AbortController()

    let result

    try {
      if (!this.#initialized) {
        await this.#initialize()
      }

      const requestId = crypto.randomUUID()

      this.#lambdaContext.setRequestId(requestId)
      this.#lambdaContext.setClientContext(clientContext)

      const context = this.#lambdaContext.create()

      this.#startExecutionTimer()

      result = await Promise.race([
        this.#handlerRunner.run(this.#event, context),
        ...(this.#noTimeout ? [] : [this.#timeoutAndTerminate(abortController.signal)]),
      ])

      this.#stopExecutionTimer()

      // TEMP TODO FIXME find better solution
      if (!this.#handlerRunner.isDockerRunner()) {
        log.notice(
          `(λ: ${
            this.#functionKey
          }) RequestId: ${requestId}  Duration: ${this.#executionTimeInMillis().toFixed(
            2,
          )} ms  Billed Duration: ${this.#billedExecutionTimeInMillis()} ms`,
        )
      }
    } catch (err) {
      if (err instanceof LambdaTimeoutError) {
        await this.#handlerRunner.cleanup()
      }

      throw err
    } finally {
      abortController.abort()

      this.#status = "IDLE"

      this.#startIdleTimer()
    }

    return result
  }
}
