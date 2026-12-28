import { execa } from "execa"
import promiseMemoize from "p-memoize"

import { log } from "../../../utils/log.js"

export default class DockerImage {
  #imageNameTag = null

  static #memoizedPull = promiseMemoize(DockerImage.#pullImage)

  constructor(imageNameTag) {
    this.#imageNameTag = imageNameTag
  }

  static async #isAvailableLocally(imageNameTag) {
    try {
      await execa("docker", ["image", "inspect", imageNameTag])
    } catch {
      return false
    }

    return true
  }

  static async #pullImage(imageNameTag) {
    log.debug(`Downloading base Docker image... (${imageNameTag})`)

    try {
      await execa("docker", ["pull", imageNameTag])
    } catch (err) {
      // e.g. when offline, an image which was pulled before can still be used
      if (await DockerImage.#isAvailableLocally(imageNameTag)) {
        log.warning(
          `Failed to pull Docker image '${imageNameTag}', using the local image, which may be outdated: ${err.stderr}`,
        )

        return
      }

      log.error(err.stderr)

      throw err
    }
  }

  async pull() {
    return DockerImage.#memoizedPull(this.#imageNameTag)
  }
}
