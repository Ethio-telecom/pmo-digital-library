import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useI18n } from "./i18n-provider"

export function LanguageSelect() {
  const { language, setLanguage, t } = useI18n()

  return (
    <Select
      value={language}
      onValueChange={(value) => {
        if (value === "en" || value === "am") setLanguage(value)
      }}
    >
      <SelectTrigger aria-label={t("Language")} size="sm">
        <SelectValue>{language === "en" ? "English" : "አማርኛ"}</SelectValue>
      </SelectTrigger>
      <SelectContent align="end">
        <SelectItem value="en">English</SelectItem>
        <SelectItem value="am">አማርኛ</SelectItem>
      </SelectContent>
    </Select>
  )
}
