import unflat from "array-unflat-js"

const { fromEntries } = Object

// API Gateway HTTP API lower cases the header names, and combines duplicate headers with commas.
// https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-develop-integrations-lambda.html
// (rawHeaders: Array<string>): { [Lowercase<string>]: string }
export default function parseHeadersForPayloadV2(rawHeaders) {
  if (rawHeaders.length === 0) {
    return null
  }

  const map = new Map()

  for (const [name, value] of unflat(rawHeaders)) {
    const key = name.toLowerCase()

    // cookies are not separated by commas, and have their own field in the event
    map.set(key, map.has(key) && key !== "cookie" ? `${map.get(key)},${value}` : value)
  }

  return fromEntries(map)
}
