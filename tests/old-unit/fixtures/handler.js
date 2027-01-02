"use strict"

const { stringify } = JSON

exports.basicAuthentication1 = (event, context, cb) => {
  const response = {
    body: stringify({
      message: "Private Function Executed Correctly",
    }),
    statusCode: 200,
  }
  cb(null, response)
}

exports.basicAuthentication2 = (event, context, cb) => {
  const response = {
    body: stringify({
      message: "Private Function Executed Correctly",
    }),
    statusCode: 200,
  }
  cb(null, response)
}

exports.usersIndex1 = (event, context, cb) => cb(null, "Hello World")

exports.usersIndex2 = (event, context, cb) => cb(new Error("Internal Server Error"))

exports.usersIndex3 = (event, context, cb) => cb(new Error("[401] Unauthorized"))

exports.fn1 = (event, context, cb) =>
  cb(null, {
    body: stringify({ data: "data" }),
    statusCode: 200,
  })

exports.fn2 = (event, context, cb) =>
  cb(null, {
    body: stringify({ data: "data" }),
    headers: {
      "content-type": "application/json",
    },
    statusCode: 200,
  })

exports.fn3 = (event, context, cb) =>
  cb(null, {
    body: stringify({ data: "data" }),
    headers: {
      "content-type": "application/vnd.api+json",
    },
    statusCode: 200,
  })

exports.fn4 = (event, context, cb) =>
  cb(null, {
    body: stringify({ data: "data" }),
    statusCode: 200,
  })

exports.fn5 = (event, context, cb) =>
  cb(null, {
    body: null,
    statusCode: 201,
  })

exports.fn6 = (event, context, cb) =>
  cb(null, {
    body: null,
    statusCode: 201,
  })

exports.fn7 = (event, context, cb) =>
  cb(null, {
    headers: { "set-cookie": "foo=bar", "set-COOKIE": "floo=baz" },
    statusCode: 200,
  })

exports.test = (event, context, cb) =>
  cb(null, {
    body: "Hello",
    statusCode: 200,
  })

const rawBody = `{
\t"type": "notification_event",
\t"app_id": "q8sn4hth",
\t"data": {
\t\t"type": "notification_event_data",
\t\t\t"item": {
\t\t\t\t"type": "ping",
\t\t\t\t"message": "something something interzen"
\t\t\t}
\t\t},
\t"links": {},
\t"id": null,
\t"topic": "ping",
\t"delivery_status": null,
\t"delivery_attempts": 1,
\t"delivered_at": 0,
\t"first_sent_at": 1513466985,
\t"created_at": 1513466985,
\t"self": null
}`

exports.rawJsonBody = (event, context, cb) => {
  if (event.body === rawBody) {
    const response = {
      body: stringify({
        message: "JSON body was not stripped of newlines or tabs",
      }),
      statusCode: 200,
    }

    cb(null, response)
  } else {
    cb("JSON body was mangled")
  }
}

exports.promise = () =>
  Promise.resolve({
    body: stringify({ message: "Hello World" }),
    statusCode: 200,
  })

exports.promiseDeferred = () =>
  new Promise((resolve) => {
    setTimeout(
      () =>
        resolve({
          body: stringify({ message: "Hello World" }),
          statusCode: 200,
        }),
      10,
    )
  })

exports.doneDeferred = (request, context, cb) =>
  setTimeout(
    () =>
      cb(null, {
        body: stringify({ message: "Hello World" }),
        statusCode: 200,
      }),
    10,
  )

exports.throwDone = () => {
  throw new Error("This is an error")
}

exports.asyncFunction = async () => ({
  body: stringify({ message: "Hello World" }),
  statusCode: 200,
})

exports.asyncFunctionThrows = async () => {
  throw new Error("This is an error")
}

exports.asyncFunctionThrowsNotFound = async () => {
  throw new Error("Not found: user 42")
}

exports.asyncFunctionThrowsWithStatusCode = async () => {
  throw new Error("[404] Not found")
}

exports.asyncFunctionReturnsNothing = async () => {}

// oxlint-disable-next-line prefer-promise-reject-errors
exports.asyncFunctionRejectsWithNull = () => Promise.reject(null)

// String() throws for an object without a prototype
exports.asyncFunctionRejectsWithNullPrototypeObject = () => Promise.reject(Object.create(null))

exports.fn8 = (event, context, cb) =>
  cb(null, {
    body: null,
    statusCode: 204,
  })

exports.headers = (event, context, cb) => cb(null, {})

exports.cookie = (event, context, cb) => cb(null, {})

exports.fn9 = (event, context, cb) =>
  cb(null, {
    headers: {
      "Set-Cookie": "mycookie=123",
    },
  })

exports.fn10 = (event, context, cb) =>
  cb(null, {
    headers: {
      "Set-Cookie": "mycookie=123",
    },
  })

exports.fn11 = (event, context, cb) =>
  cb(null, {
    headers: {
      "Set-Cookie": "mycookie=123",
    },
  })

// the encoded bytes aren't valid UTF-8
exports.base64Body = async function base64Body() {
  return "UEsDBP/+AA=="
}

exports.authorizer = async function authorizer(event) {
  return {
    body: stringify(event.requestContext.authorizer),
    statusCode: 200,
  }
}

exports.routeAuthorizer = async function routeAuthorizer(event) {
  // payload version 2.0 has a routeArn, rawPath and routeKey instead
  const { path, resource } = event
  const methodArn = event.methodArn ?? event.routeArn

  return {
    context: {
      methodArn,
      path: event.rawPath ?? path,
      resource: resource ?? event.routeKey,
    },
    policyDocument: {
      Statement: [{ Action: "execute-api:Invoke", Effect: "Allow", Resource: methodArn }],
      Version: "2012-10-17",
    },
    principalId: "user",
  }
}

exports.route = async function route(event) {
  return {
    body: stringify({
      authorizer: event.requestContext.authorizer,
      httpPath: event.requestContext.http?.path,
      path: event.path,
      rawPath: event.rawPath,
      resource: event.resource,
      resourcePath: event.requestContext.resourcePath,
    }),
    statusCode: 200,
  }
}

// requestPath is $context.resourcePath in the default request template
exports.requestPath = async function requestPath(event) {
  return event.requestPath
}
