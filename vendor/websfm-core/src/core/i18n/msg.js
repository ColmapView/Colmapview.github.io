// Making a message, without the catalogues: what core and the workers need to return
// one (core/i18n/index.js renders it). Kept apart so a worker that only names messages
// does not bundle every language.
export const msg = (key, params) => (params ? { key, params } : { key })
// The keys of one area: scoped('dense.effect')('fit', params) is msg('dense.effect.fit', params).
export const scoped = (prefix) => (key, params) => msg(`${prefix}.${key}`, params)
export const isMsg = (v) => v != null && typeof v === 'object' && typeof v.key === 'string'

// An error the user can act on ("Build an orthophoto first"): `err.msg` is the message a
// toast or dialog shows in the user's language (txError); `err.message` is its English,
// for the log, once core/i18n/index.js has loaded (on the main thread). In a worker it is
// the key until the error reaches the main thread, where computeClient.js renders it.
let renderError = null
export const setErrorRenderer = (fn) => {
  renderError = fn
}
export function userError(m) {
  const err = new Error(m.key)
  err.msg = m
  // Code that adds to a message (`err.message += …`) makes it plain English text.
  Object.defineProperty(err, 'message', {
    get: () => (renderError ? renderError(m) : m.key),
    set: (text) => {
      delete err.msg
      Object.defineProperty(err, 'message', { value: text, writable: true, configurable: true })
    },
    configurable: true,
  })
  return err
}
