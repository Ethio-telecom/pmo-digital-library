// Vitest runs these tests under jsdom. Node 26 also ships a native
// `localStorage` global, but without `--localstorage-file` it is `undefined`
// and exposed as an own, non-configurable property of `globalThis`. That
// prevents jsdom from installing its browser-like `localStorage`, so
// `window.localStorage` ends up undefined and any storage access throws.
// Install an in-memory implementation so tests behave like a real browser.
function createStorage(): Storage {
  const store = new Map<string, string>()

  return {
    get length() {
      return store.size
    },
    clear() {
      store.clear()
    },
    getItem(key) {
      return store.get(key) ?? null
    },
    key(index) {
      return Array.from(store.keys())[index] ?? null
    },
    removeItem(key) {
      store.delete(key)
    },
    setItem(key, value) {
      store.set(key, String(value))
    },
  }
}

if ((globalThis as { localStorage?: Storage }).localStorage === undefined) {
  Object.defineProperty(globalThis, "localStorage", {
    value: createStorage(),
    configurable: true,
    writable: true,
  })
}
