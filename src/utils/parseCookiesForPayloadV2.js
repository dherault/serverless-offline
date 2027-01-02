// API Gateway HTTP API has the cookies of the request in their own field of the event.
// https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-develop-integrations-lambda.html
// (cookieHeader: string | undefined): Array<string> | undefined
export default function parseCookiesForPayloadV2(cookieHeader) {
  const cookies = cookieHeader
    ?.split(";")
    .map((cookie) => cookie.trim())
    .filter(Boolean)

  return cookies?.length ? cookies : undefined
}
