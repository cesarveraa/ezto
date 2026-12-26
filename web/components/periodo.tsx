"use client"

import { CalendarIcon } from "lucide-react"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { hoy, masDias, useLanguage } from "@/lib/idioma"

export type Rango = { start: string; end: string }
export const ultimos = (dias: number): Rango => ({ start: masDias(hoy(), 1 - dias), end: hoy() })

export function Periodo({ valor, alCambiar }: { valor: Rango; alCambiar: (r: Rango) => void }) {
  const { t, fecha } = useLanguage()
  const [abierto, setAbierto] = useState(false)
  const corta = (d: string) => fecha(d, { day: "numeric", month: "short", year: "numeric" })
  return (
    <Popover open={abierto} onOpenChange={setAbierto}>
      <PopoverTrigger asChild>
        <Button variant="outline" className="justify-start font-normal" aria-label={`${t("dashboard.range.label")}: ${corta(valor.start)} – ${corta(valor.end)}`}>
          <CalendarIcon className="mr-2 h-4 w-4" aria-hidden />
          {corta(valor.start)} – {corta(valor.end)}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 space-y-4" align="end">
        <div className="grid grid-cols-2 gap-2">
          {([7, 14, 30, 90] as const).map((n) => (
            <Button
              key={n}
              size="sm"
              variant={valor.end === hoy() && valor.start === ultimos(n).start ? "default" : "outline"}
              onClick={() => {
                alCambiar(ultimos(n))
                setAbierto(false)
              }}
            >
              {t(`dashboard.range.days${n}`)}
            </Button>
          ))}
        </div>
        <div className="space-y-2">
          <Label htmlFor="desde">{t("dashboard.range.from")}</Label>
          {/* Un año como mucho: es lo que acepta la API. */}
          <Input id="desde" type="date" value={valor.start} max={valor.end} min={masDias(valor.end, -366)} onChange={(e) => e.target.validity.valid && e.target.value && alCambiar({ ...valor, start: e.target.value })} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="hasta">{t("dashboard.range.to")}</Label>
          <Input
            id="hasta"
            type="date"
            value={valor.end}
            min={valor.start}
            max={hoy()}
            onChange={(e) => {
              const end = e.target.value
              if (!end || !e.target.validity.valid) return
              alCambiar({ start: valor.start < masDias(end, -366) ? masDias(end, -366) : valor.start, end })
            }}
          />
        </div>
      </PopoverContent>
    </Popover>
  )
}
