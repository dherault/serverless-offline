import assert from "node:assert"
import { tmpdir } from "node:os"
import { env } from "node:process"

import { join } from "desm"

import WorkerThreadRunner from "../WorkerThreadRunner.js"

describe("WorkerThreadRunner", () => {
  let runner

  beforeEach(() => {
    env.WORKER_THREAD_RUNNER_TEST = "secret"

    const fixtures = join(import.meta.url, "fixtures")

    runner = new WorkerThreadRunner(
      {
        codeDir: fixtures,
        functionKey: "foo",
        handler: "tmpdir-fixture.handler",
        servicePath: fixtures,
        timeout: 30_000,
      },
      env.TMPDIR ? { TMPDIR: env.TMPDIR } : {},
    )
  })

  afterEach(async () => {
    delete env.WORKER_THREAD_RUNNER_TEST

    await runner.cleanup()
  })

  it("should let the handler use the folder for temporary files", async () => {
    const result = await runner.run({}, {})

    assert.strictEqual(result.tmpdir, tmpdir())
  })

  it("should not pass other env variables of the main process", async () => {
    const result = await runner.run({}, {})

    assert.strictEqual(result.envKeys.includes("WORKER_THREAD_RUNNER_TEST"), false)
  })
})
