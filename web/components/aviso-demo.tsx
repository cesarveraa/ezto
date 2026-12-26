"use client"

import { Button } from "@/components/ui/button"
import { reiniciarDemo } from "@/lib/demo"
import { useLanguage } from "@/lib/idioma"

export function AvisoDemo() {
  const { t } = useLanguage()
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 bg-muted px-4 py-1 text-center text-xs text-muted-foreground">
      <span>{t("demo.notice")}</span>
      <Button variant="link" size="sm" className="h-6 px-0 text-xs text-foreground underline" onClick={reiniciarDemo}>
        {t("demo.reset")}
      </Button>
    </div>
  )
}
