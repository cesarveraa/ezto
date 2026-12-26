"use client"

import { Button } from "@/components/ui/button"
import { useLanguage } from "@/lib/idioma"

export function LanguageToggle() {
  const { language, setLanguage, t } = useLanguage()
  return (
    <Button
      variant="ghost"
      size="icon"
      className="h-9 w-9 text-sm"
      onClick={() => setLanguage(language === "es" ? "en" : "es")}
      aria-label={t("common.changeLanguage")}
    >
      {language.toUpperCase()}
    </Button>
  )
}
