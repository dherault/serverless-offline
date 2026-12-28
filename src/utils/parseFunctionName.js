// optional ARN or partial ARN prefix, function name, optional version or alias
const functionNamePattern =
  /^(?:(?:arn:[^:]+:lambda:[^:]+:)?\d{12}:function:)?(?<name>[^:]+)(?::[^:]+)?$/

// The aws-sdk accepts the name, the ARN and the partial ARN of a function,
// all of them with or without a version or an alias:
//   my-function
//   my-function:v1
//   123456789012:function:my-function
//   arn:aws:lambda:us-west-2:123456789012:function:my-function
// https://docs.aws.amazon.com/lambda/latest/api/API_Invoke.html
export default function parseFunctionName(functionName) {
  return functionNamePattern.exec(functionName)?.groups.name ?? functionName
}
