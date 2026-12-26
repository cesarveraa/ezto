"use client"

import { Download } from "lucide-react"
import { useState } from "react"
import { Periodo, ultimos } from "@/components/periodo"
import { Encabezado, Estado, Filtro, Tabla } from "@/components/tabla"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { descargar } from "@/lib/api"
import { useAccion, useDatos } from "@/lib/datos"
import { useLanguage } from "@/lib/idioma"

type Tipo = "financial" | "attendance" | "membership"
type Reporte = { columns: string[]; rows: (string | number)[][]; count: number; total: number }

export default function ReportsPage() {
  const { t, bs } = useLanguage()
  const [tipo, setTipo] = useState<Tipo>("financial")
  const [rango, setRango] = useState(() => ultimos(30))
  const ruta = `/reports/${tipo}?start=${rango.start}&end=${rango.end}`
  const reporte = useDatos<Reporte>(ruta)
  const bajar = useAccion(() => descargar(`${ruta}&format=csv`, `ezto-${tipo}-${rango.start}-${rango.end}.csv`))
  return (
    <div className="space-y-4">
      <Encabezado titulo={t("reports.title")}>
        <Button onClick={() => bajar.mutate()} disabled={bajar.isPending || !reporte.data?.count}>
          <Download className="mr-2 h-4 w-4" aria-hidden />
          {t("reports.download")}
        </Button>
      </Encabezado>
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div className="space-y-1.5">
            <CardTitle>{t(`reports.type.${tipo}`)}</CardTitle>
            <CardDescription>{reporte.data && t(`reports.totals.${tipo}`, { count: reporte.data.count, total: bs(reporte.data.total) })}</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Filtro nombre={t("reports.type.label")} valor={tipo} alCambiar={setTipo} opciones={(["financial", "attendance", "membership"] as const).map((x) => [x, t(`reports.type.${x}`)])} />
            <Periodo valor={rango} alCambiar={setRango} />
          </div>
        </CardHeader>
        <CardContent>
          <Estado consulta={reporte} alto={10}>
            {(r) => (
              <>
                {r.count > r.rows.length && <p className="mb-2 text-sm text-muted-foreground">{t("reports.onlyLast")}</p>}
                <Tabla
                  vacio={t("reports.empty")}
                  filas={r.rows.map((celdas, i) => ({ id: String(i), celdas })).reverse()}
                  columnas={r.columns.map((titulo, c) => ({
                    titulo,
                    tipo: titulo.includes("(Bs)") ? ("final" as const) : undefined,
                    ver: (f: { celdas: (string | number)[] }) => <span className="whitespace-nowrap">{typeof f.celdas[c] === "number" ? bs(f.celdas[c]).slice(3) : f.celdas[c]}</span>,
                  }))}
                />
              </>
            )}
          </Estado>
        </CardContent>
      </Card>
    </div>
  )
}
