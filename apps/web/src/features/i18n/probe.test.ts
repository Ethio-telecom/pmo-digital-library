import { it } from "vitest"

it("probe env", () => {
  // eslint-disable-next-line no-console
  console.log("typeof window:", typeof window)
  // eslint-disable-next-line no-console
  console.log("typeof localStorage:", typeof localStorage)
  // eslint-disable-next-line no-console
  console.log("typeof window.localStorage:", typeof (window as any)?.localStorage)
  // eslint-disable-next-line no-console
  console.log("hasOwn localStorage on window:", Object.prototype.hasOwnProperty.call(window ?? {}, "localStorage"))
  // eslint-disable-next-line no-console
  console.log("global keys with storage:", Object.keys(globalThis).filter((k) => k.toLowerCase().includes("storage")))
})
