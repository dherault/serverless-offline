import assert from "node:assert"
import { chmod, copyFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"
import process from "node:process"
import { mock } from "node:test"
import { fileURLToPath } from "node:url"

import { log } from "../../../../utils/log.js"
import DockerImage from "../DockerImage.js"

const PULL_ERROR = "Error response from daemon: no such host"

describe("DockerImage pull", () => {
  let directory
  let errorLog
  let originalPath
  let warningLog

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "offline-docker-image-"))
    const fixture = fileURLToPath(new URL("fixtures/docker-fixture.cjs", import.meta.url))
    const executable = join(directory, "docker")
    await copyFile(fixture, executable)
    await chmod(executable, 0o755)
    await writeFile(join(directory, "docker.cmd"), `@"${process.execPath}" "${fixture}" %*\r\n`)
    originalPath = process.env.PATH
    process.env.PATH = `${directory}${delimiter}${originalPath}`
    process.env.DOCKER_TEST_LOG = join(directory, "commands.jsonl")
    errorLog = mock.method(log, "error", () => {})
    warningLog = mock.method(log, "warning", () => {})
  })

  afterEach(async () => {
    mock.restoreAll()
    process.env.PATH = originalPath
    delete process.env.DOCKER_TEST_LOCAL_IMAGE
    delete process.env.DOCKER_TEST_LOG
    delete process.env.DOCKER_TEST_PULL_ERROR
    await rm(directory, { force: true, recursive: true })
  })

  async function getCommands() {
    const commands = await readFile(process.env.DOCKER_TEST_LOG, "utf8")

    return commands
      .trim()
      .split("\n")
      .map((command) => JSON.parse(command))
  }

  // pulls are memoized by image name, every test needs its own
  it("should only pull when the pull succeeds", async () => {
    await new DockerImage("lambda/pulled").pull()

    assert.deepStrictEqual(await getCommands(), [["pull", "lambda/pulled"]])
    assert.strictEqual(warningLog.mock.callCount(), 0)
  })

  it("should use the local image and warn when the pull fails", async () => {
    process.env.DOCKER_TEST_PULL_ERROR = PULL_ERROR
    process.env.DOCKER_TEST_LOCAL_IMAGE = "lambda/local"

    await new DockerImage("lambda/local").pull()

    assert.strictEqual(errorLog.mock.callCount(), 0)
    assert.strictEqual(warningLog.mock.callCount(), 1)
    const [message] = warningLog.mock.calls[0].arguments
    assert.match(message, /lambda\/local/)
    assert.ok(message.includes(PULL_ERROR))
  })

  it("should reject with the pull error when there is no local image", async () => {
    process.env.DOCKER_TEST_PULL_ERROR = PULL_ERROR

    await assert.rejects(new DockerImage("lambda/missing").pull(), { stderr: PULL_ERROR })

    assert.deepStrictEqual(errorLog.mock.calls[0].arguments, [PULL_ERROR])
    assert.strictEqual(warningLog.mock.callCount(), 0)
  })
})
