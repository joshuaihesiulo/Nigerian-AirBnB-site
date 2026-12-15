// One request per page load: re-renders, StrictMode and lock/unlock remounts
// all share the first answer instead of asking the browser again.
let request = null

/** Resolves true if storage is (or became) persistent, false if refused, null if unknown. */
export function requestPersist() {
  if (request) return request
  request = (async () => {
    const storage = typeof navigator !== 'undefined' ? navigator.storage : undefined
    if (!storage || typeof storage.persist !== 'function') return null
    try {
      if (typeof storage.persisted === 'function' && (await storage.persisted())) return true
    } catch {
      // Fall through and ask anyway.
    }
    try {
      return (await storage.persist()) === true
    } catch {
      return null
    }
  })()
  return request
}

/** Test helper: forget the cached answer. */
export function resetPersistRequest() {
  request = null
}
