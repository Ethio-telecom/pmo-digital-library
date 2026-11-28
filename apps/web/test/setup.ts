/**
 * jsdom does not expose `localStorage` in this setup because Node's own
 * experimental `localStorage` global (Node 22+) is not enabled without
 * `--localstorage-file`. Provide a small in-memory Storage so tests that
 * exercise persistence work deterministically.
 */
class MemoryStorage implements Storage {
  private store = new Map<string, string>()

  get length() {
    return this.store.size
  }

  clear() {
    this.store.clear()
  }

  getItem(key: string) {
    return this.store.has(key) ? (this.store.get(key) as string) : null
  }

  key(index: number) {
    return Array.from(this.store.keys())[index] ?? null
  }

  removeItem(key: string) {
    this.store.delete(key)
  }

  setItem(key: string, value: string) {
    this.store.set(key, String(value))
  }
}

const storage = new MemoryStorage()

Object.defineProperty(window, "localStorage", {
  value: storage,
  configurable: true,
})
Object.defineProperty(globalThis, "localStorage", {
  value: storage,
  configurable: true,
})
