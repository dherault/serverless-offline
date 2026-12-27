export default function getApiKeysValues(apiKeys) {
  return new Set(
    apiKeys
      .flatMap((apiKey) => {
        if (typeof apiKey === "string") {
          return [apiKey]
        }

        // keys can be grouped by usage plan, e.g. { myPlan: [{ name, value }] }
        const [planKeys] = Object.values(apiKey ?? {})
        const keys = Array.isArray(planKeys) ? planKeys : [apiKey]

        // plain strings in a usage plan are key names, and don't have a value
        return keys.map((key) => key?.value)
      })
      .filter((value) => !!value),
  )
}
