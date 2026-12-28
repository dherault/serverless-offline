import assert from "node:assert"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join as pathJoin } from "node:path"
import { env } from "node:process"

import { join } from "desm"

import WorkerThreadRunner from "../WorkerThreadRunner.js"

describe("WorkerThreadRunner", () => {
  const fixtures = join(import.meta.url, "fixtures")

  const createRunner = (functionEnv) =>
    new WorkerThreadRunner(
      {
        codeDir: fixtures,
        functionKey: "foo",
        handler: "tmpdir-fixture.handler",
        servicePath: fixtures,
        timeout: 30_000,
      },
      functionEnv,
    )

  let runner

  beforeEach(() => {
    env.WORKER_THREAD_RUNNER_TEST = "secret"

    runner = createRunner(env.TMPDIR ? { TMPDIR: env.TMPDIR } : {})
  })

  afterEach(async () => {
    delete env.WORKER_THREAD_RUNNER_TEST

    await runner.cleanup()
  })

  it("should let the handler use the folder for temporary files", async () => {
    const result = await runner.run({}, {})

    assert.strictEqual(result.tmpdir, tmpdir())
  })

  it("should prefer the folder for temporary files which the function sets", async () => {
    const folder = await mkdtemp(pathJoin(tmpdir(), "serverless-offline-"))
    const tmpRunner = createRunner({ TMP: folder })

    try {
      const result = await tmpRunner.run({}, {})

      assert.strictEqual(result.tmpdir, folder)
    } finally {
      await tmpRunner.cleanup()
      await rm(folder, { force: true, recursive: true })
    }
  })

  it("should not pass other env variables of the main process", async () => {
    const result = await runner.run({}, {})

    assert.strictEqual(result.envKeys.includes("WORKER_THREAD_RUNNER_TEST"), false)
  })
})
