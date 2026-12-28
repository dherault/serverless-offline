import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { env } from "node:process"

export async function handler() {
  const folder = await mkdtemp(join(tmpdir(), "serverless-offline-"))

  await rm(folder, { recursive: true })

  return {
    envKeys: Object.keys(env),
    tmpdir: tmpdir(),
  }
}
