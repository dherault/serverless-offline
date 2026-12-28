"use strict"

module.exports = function authenticationProvider(endpoint, functionKey) {
  return {
    getAuthenticateFunction() {
      return {
        async authenticate(request, h) {
          return h.authenticated({ credentials: { context: { user: functionKey } } })
        },
      }
    },

    name: functionKey,
    scheme: "scheme",
  }
}
