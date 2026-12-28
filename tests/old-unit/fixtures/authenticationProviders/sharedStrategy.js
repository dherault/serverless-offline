"use strict"

module.exports = function authenticationProvider() {
  return {
    getAuthenticateFunction() {
      return {
        async authenticate(request, h) {
          return h.authenticated({ credentials: { context: { user: "shared" } } })
        },
      }
    },

    name: "strategy",
    scheme: "scheme",
  }
}
