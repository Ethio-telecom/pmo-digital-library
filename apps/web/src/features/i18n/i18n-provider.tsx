import { createContext, useContext, useEffect, useState } from "react"
import { amharic } from "./translations"

export type Language = "en" | "am"
const storageKey = "language"

type I18nContextValue = {
  language: Language
  setLanguage: (language: Language) => void
  t: (english: string) => string
}

const I18nContext = createContext<I18nContextValue>({
  language: "en",
  setLanguage: () => {},
  t: (english) => english,
})

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>(() => {
    if (typeof window === "undefined") return "en"
    return window.localStorage.getItem(storageKey) === "am" ? "am" : "en"
  })

  useEffect(() => {
    document.documentElement.lang = language
  }, [language])

  function setLanguage(next: Language) {
    window.localStorage.setItem(storageKey, next)
    setLanguageState(next)
  }

  return (
    <I18nContext
      value={{
        language,
        setLanguage,
        t: (english) =>
          language === "am" ? (amharic[english] ?? english) : english,
      }}
    >
      {children}
    </I18nContext>
  )
}

export function useI18n() {
  return useContext(I18nContext)
}
