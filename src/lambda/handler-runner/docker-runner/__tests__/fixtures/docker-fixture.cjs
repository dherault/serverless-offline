#!/usr/bin/env node
const { appendFileSync } = require("node:fs")
const { argv, env, exit } = require("node:process")

const args = argv.slice(2)
appendFileSync(env.DOCKER_TEST_LOG, `${JSON.stringify(args)}\n`)

switch (args[0]) {
  case "create": {
    console.log("test-container")
    break
  }
  case "start": {
    // The runtime logs this before its HTTP listener is necessarily ready.
    console.log("exec '/var/runtime/bootstrap' (cwd=/var/task, handler=)")
    break
  }
  case "port": {
    console.log("8080/tcp -> 0.0.0.0:12345")
    break
  }
  case "network": {
    console.log("172.17.0.1")
    break
  }
  case "pull": {
    if (env.DOCKER_TEST_PULL_ERROR) {
      console.error(env.DOCKER_TEST_PULL_ERROR)
      exit(1)
    }
    break
  }
  case "image": {
    // docker image inspect <image>
    if (args.at(-1) !== env.DOCKER_TEST_LOCAL_IMAGE) {
      console.error(`Error response from daemon: No such image: ${args.at(-1)}`)
      exit(1)
    }
    break
  }
  default: {
    break
  }
}
