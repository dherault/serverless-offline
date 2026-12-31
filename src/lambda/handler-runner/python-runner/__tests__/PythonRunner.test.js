import assert from "node:assert"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { env } from "node:process"

import { setLogUtils } from "../../../../utils/log.js"
import PythonRunner from "../PythonRunner.js"

const fixturesPath = "src/lambda/handler-runner/python-runner/__tests__/fixtures"

function createPythonRunner(handlerName, modulePath = `${fixturesPath}/handler`) {
  return new PythonRunner(
    {
      handler: `${modulePath}.${handlerName}`,
      runtime: "python3.12",
    },
    {},
  )
}

describe("PythonRunner", function desc() {
  let pythonRunner

  before(function before() {
    // Could not find 'Python 3' executable, skipping 'Python' tests.
    if (!env.PYTHON3_DETECTED) {
      this.skip()
    }
  })

  afterEach(() => {
    pythonRunner?.cleanup()
    pythonRunner = undefined
  })

  it("should return the result of the handler", async () => {
    pythonRunner = createPythonRunner("echo_handler")

    assert.deepStrictEqual(await pythonRunner.run({ foo: "bar" }, {}), {
      foo: "bar",
    })
  })

  it("should return the result of consecutive invocations", async () => {
    pythonRunner = createPythonRunner("echo_handler")

    assert.deepStrictEqual(await pythonRunner.run({ n: 1 }, {}), { n: 1 })
    assert.deepStrictEqual(await pythonRunner.run({ n: 2 }, {}), { n: 2 })
  })

  // falsy results used to never resolve
  it("should return null when the handler returns None", async () => {
    pythonRunner = createPythonRunner("none_handler")

    assert.strictEqual(await pythonRunner.run({}, {}), null)
  })

  it("should return 0 when the handler returns 0", async () => {
    pythonRunner = createPythonRunner("zero_handler")

    assert.strictEqual(await pythonRunner.run({}, {}), 0)
  })

  it("should reject with the exception of the handler", async () => {
    pythonRunner = createPythonRunner("raise_handler")

    await assert.rejects(pythonRunner.run({}, {}), {
      message: "boom",
      name: "ValueError",
    })
  })

  it("should keep working after the handler raised", async () => {
    pythonRunner = createPythonRunner("raise_handler")

    await assert.rejects(pythonRunner.run({}, {}))
    await assert.rejects(pythonRunner.run({}, {}), { message: "boom" })
  })

  it("should base64 encode a bytes body", async () => {
    pythonRunner = createPythonRunner("bytes_body_handler")

    assert.deepStrictEqual(await pythonRunner.run({}, {}), {
      body: "aGVsbG8=",
      isBase64Encoded: true,
      statusCode: 200,
    })
  })

  it("should serialize a Decimal as a number", async () => {
    pythonRunner = createPythonRunner("decimal_handler")

    assert.deepStrictEqual(await pythonRunner.run({}, {}), { value: 1.5 })
  })

  // a float would overflow to Infinity, which is not valid JSON
  it("should serialize a Decimal which is too large for a float", async () => {
    pythonRunner = createPythonRunner("huge_decimal_handler")

    assert.deepStrictEqual(await pythonRunner.run({}, {}), {
      value: Infinity,
    })
  })

  it("should reject a result which can't be serialized to JSON", async () => {
    pythonRunner = createPythonRunner("nan_handler")

    await assert.rejects(pythonRunner.run({}, {}), { name: "ValueError" })
  })

  it("should reject when the handler exits the process", async () => {
    pythonRunner = createPythonRunner("exit_handler")

    await assert.rejects(pythonRunner.run({}, {}), /exited unexpectedly/)
  })

  it("should keep working after the handler exited the process", async () => {
    pythonRunner = createPythonRunner("exit_on_demand_handler")

    await assert.rejects(pythonRunner.run({ exit: true }, {}), /exited unexpectedly/)
    assert.deepStrictEqual(await pythonRunner.run({ n: 1 }, {}), { n: 1 })
  })

  it("should reject with the exception raised while importing the module", async () => {
    pythonRunner = createPythonRunner("handler", `${fixturesPath}/raise_on_import`)

    const expected = (err) => {
      assert.strictEqual(err.name, "ValueError")
      assert.strictEqual(err.message, "boom on import")
      assert.match(err.stack, /raise_on_import\.py", line 4/)
      return true
    }

    await assert.rejects(pythonRunner.run({}, {}), expected)
    await assert.rejects(pythonRunner.run({}, {}), expected)
  })

  it("should reject when the module does not exist", async () => {
    pythonRunner = createPythonRunner("handler", `${fixturesPath}/does_not_exist`)

    await assert.rejects(pythonRunner.run({}, {}), { name: "ModuleNotFoundError" })
  })

  it("should reject when the handler does not exist in the module", async () => {
    pythonRunner = createPythonRunner("does_not_exist")

    await assert.rejects(pythonRunner.run({}, {}), {
      message: /does_not_exist/,
      name: "AttributeError",
    })
  })

  it("should load the module again after it could not be imported", async () => {
    const dir = await mkdtemp(`${fixturesPath}/tmp`)

    try {
      // the helper itself is imported successfully, so python caches it
      await writeFile(join(dir, "handler.py"), "from .helper import handler\n")
      await writeFile(join(dir, "helper.py"), "")

      pythonRunner = createPythonRunner("handler", `${dir}/handler`)

      await assert.rejects(pythonRunner.run({}, {}), { name: "ImportError" })

      await writeFile(join(dir, "helper.py"), "def handler(event, context):\n    return event\n")

      assert.deepStrictEqual(await pythonRunner.run({ n: 1 }, {}), { n: 1 })
    } finally {
      await rm(dir, { force: true, recursive: true })
    }
  })

  // the invocations below used to never settle
  describe("when the handler prints without a trailing newline", function printDesc() {
    this.timeout(30_000)

    it("should return the result", async () => {
      pythonRunner = createPythonRunner("print_handler")

      assert.strictEqual(await pythonRunner.run({ text: "x" }, {}), 1)
      assert.strictEqual(await pythonRunner.run({ text: "x" }, {}), 1)
    })

    it("should reject with the exception", async () => {
      pythonRunner = createPythonRunner("print_and_raise_handler")

      await assert.rejects(pythonRunner.run({ text: "x" }, {}), {
        message: "boom",
        name: "ValueError",
      })
    })
  })

  describe("when the module replaces stdout", function stdoutDesc() {
    this.timeout(30_000)

    const modulePath = `${fixturesPath}/replaced_stdout`

    it("should return the result", async () => {
      pythonRunner = createPythonRunner("echo_handler", modulePath)

      assert.deepStrictEqual(await pythonRunner.run({ n: 1 }, {}), { n: 1 })
      assert.deepStrictEqual(await pythonRunner.run({ n: 2 }, {}), { n: 2 })
    })

    it("should reject with the exception", async () => {
      pythonRunner = createPythonRunner("raise_handler", modulePath)

      await assert.rejects(pythonRunner.run({}, {}), {
        message: "boom",
        name: "ValueError",
      })
    })
  })

  it("should reject with the import exception when the module replaced stdout", async () => {
    pythonRunner = createPythonRunner("handler", `${fixturesPath}/replaced_stdout_raise_on_import`)

    await assert.rejects(pythonRunner.run({}, {}), {
      message: "boom on import",
      name: "ValueError",
    })
  })

  describe("logged output", function logDesc() {
    this.timeout(30_000)

    let notices

    beforeEach(() => {
      notices = []

      setLogUtils({
        log: {
          debug() {},
          notice(message) {
            notices.push(message)
          },
        },
      })
    })

    afterEach(() => {
      setLogUtils({})
    })

    // invoke.py starts a new line before the response, which must not be logged
    const tests = [
      { expected: [], text: "" },
      { expected: ["x"], text: "x" },
      { expected: ["x"], text: "x\n" },
      { expected: ["", "x", ""], text: "\nx\n\n" },
      { expected: ["", ""], text: "\n\n" },
    ]

    tests.forEach(({ expected, text }) => {
      it(`should only log what the handler printed: ${JSON.stringify(text)}`, async () => {
        pythonRunner = createPythonRunner("print_handler")

        await pythonRunner.run({ text }, {})
        assert.deepStrictEqual(notices, expected)

        await pythonRunner.run({ text }, {})
        assert.deepStrictEqual(notices, [...expected, ...expected])
      })
    })
  })
})
