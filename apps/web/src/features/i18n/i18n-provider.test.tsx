import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.resetModules()
})

it("switches languages and restores the saved selection", async () => {
  const { I18nProvider, useI18n } = await import("./i18n-provider")
  const { LanguageSelect } = await import("./language-select")
  function Greeting() {
    const { t } = useI18n()
    return <p>{t("Dashboard")}</p>
  }
  const ui = (
    <I18nProvider>
      <LanguageSelect />
      <Greeting />
    </I18nProvider>
  )
  const { unmount } = render(ui)
  fireEvent.click(screen.getByRole("combobox", { name: "Language" }))
  fireEvent.keyDown(screen.getByRole("option", { name: "አማርኛ" }), {
    key: "Enter",
  })
  expect(screen.getByText("ዳሽቦርድ")).toBeTruthy()
  expect(document.documentElement.lang).toBe("am")
  expect(localStorage.getItem("language")).toBe("am")
  unmount()
  render(ui)
  expect(screen.getByText("ዳሽቦርድ")).toBeTruthy()
})
