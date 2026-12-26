"use client"

import { Check, LogIn, LogOut, X } from "lucide-react"
import { useSearchParams } from "next/navigation"
import { useRef, useState } from "react"
import { ElegirMiembro } from "@/components/elegir-miembro"
import { EstadoTexto } from "@/components/estado-texto"
import { Encabezado, Estado, Tabla } from "@/components/tabla"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { pedir } from "@/lib/api"
import { useAccion, useDatos } from "@/lib/datos"
import { useLanguage } from "@/lib/idioma"
import type { Acceso, Alerta, Miembro, Paso } from "@/lib/tipos"
import { cn } from "@/lib/utils"

export default function AccessControlPage() {
  const { t, fecha, hora } = useLanguage()
  const inicial = useSearchParams().get("tab") === "alerts" ? "alerts" : "logs"
  const accesos = useDatos<Acceso[]>("/nfc/access/logs?limit=60", { cada: 5_000 })
  const alertas = useDatos<Alerta[]>("/nfc/access/alerts", { cada: 15_000 })
  const revisar = useAccion((id: string) => pedir("POST", `/nfc/access/alerts/${id}/resolve`), t("accessControl.alerts.resolved"))
  const faltan = alertas.data?.filter((a) => !a.resolved_by).length ?? 0
  const cuando = (i: string) => (
    <span className="whitespace-nowrap">
      {fecha(i, { day: "2-digit", month: "short" })}, {hora(i)}
    </span>
  )
  return (
    <div className="space-y-4">
      <Encabezado titulo={t("accessControl.title")} />
      <Pasar />
      <Tabs defaultValue={inicial} className="space-y-4">
        <TabsList>
          <TabsTrigger value="logs">{t("accessControl.tabs.accessLogs")}</TabsTrigger>
          <TabsTrigger value="alerts">
            {t("accessControl.tabs.alerts")}
            {faltan > 0 && <span className="ml-2 rounded-full bg-orange-500 px-1.5 text-xs text-white">{faltan}</span>}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="logs">
          <Card>
            <CardHeader>
              <CardTitle>{t("accessControl.tabs.accessLogs")}</CardTitle>
            </CardHeader>
            <CardContent>
              <Estado consulta={accesos} alto={8}>
                {(lista) => (
                  <Tabla
                    filas={lista}
                    vacio={t("accessControl.accessLogs.empty")}
                    columnas={[
                      { titulo: t("accessControl.accessLogs.table.name"), tipo: "fuerte", ver: (a) => (a.reason === "unknown_card" ? t("accessControl.reasons.unknown_card") : a.name) },
                      { titulo: t("accessControl.accessLogs.table.timestamp"), ver: (a) => cuando(a.timestamp) },
                      { titulo: t("accessControl.accessLogs.table.kind"), ver: (a) => (a.kind ? t(`accessControl.accessLogs.kind.${a.kind}`) : a.reason && t(`accessControl.reasons.${a.reason}`)), extra: true },
                      { titulo: t("accessControl.accessLogs.table.type"), ver: (a) => t(`accessControl.accessLogs.type.${a.device_type}`), extra: true },
                      {
                        titulo: t("accessControl.accessLogs.table.status"),
                        ver: (a) => <EstadoTexto tono={a.status === "granted" ? "bien" : "mal"}>{t(`accessControl.accessLogs.status.${a.status}`)}</EstadoTexto>,
                      },
                    ]}
                  />
                )}
              </Estado>
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="alerts">
          <Card>
            <CardHeader>
              <CardTitle>{t("accessControl.tabs.alerts")}</CardTitle>
            </CardHeader>
            <CardContent>
              <Estado consulta={alertas}>
                {(lista) => (
                  <Tabla
                    filas={lista}
                    vacio={t("accessControl.alerts.empty")}
                    columnas={[
                      { titulo: t("accessControl.alerts.table.name"), tipo: "fuerte", ver: (a) => (a.type === "unknown_card" ? "–" : a.name) },
                      { titulo: t("accessControl.alerts.table.type"), ver: (a) => t(`accessControl.reasons.${a.type}`) },
                      { titulo: t("accessControl.alerts.table.card"), ver: (a) => a.nfc_id ?? "–", extra: true },
                      { titulo: t("accessControl.alerts.table.timestamp"), ver: (a) => cuando(a.timestamp), extra: true },
                      {
                        titulo: t("accessControl.alerts.table.status"),
                        tipo: "final",
                        ver: (a) =>
                          a.resolved_by ? (
                            <span className="text-muted-foreground">{t("accessControl.alerts.resolvedBy", { name: a.resolved_by })}</span>
                          ) : (
                            <Button size="sm" variant="outline" disabled={revisar.isPending} onClick={() => revisar.mutate(a.id)}>
                              <Check className="mr-2 h-4 w-4" aria-hidden />
                              {t("accessControl.alerts.resolve")}
                            </Button>
                          ),
                      },
                    ]}
                  />
                )}
              </Estado>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}

/** Un lector USB escribe el número de la tarjeta y Enter, como un teclado: por eso basta con un campo de texto. */
function Pasar() {
  const { t, fecha } = useLanguage()
  const [tarjeta, setTarjeta] = useState("")
  const [miembro, setMiembro] = useState<Miembro | null>(null)
  const campo = useRef<HTMLInputElement>(null)
  const pasar = useAccion((quien: { nfc_id?: string; member_id?: string }) => pedir<Paso>("POST", "/nfc/access", quien))
  const r = pasar.data
  const Icono = !r?.access_granted ? X : r.kind === "exit" ? LogOut : LogIn
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("accessControl.pass.title")}</CardTitle>
        <CardDescription>{t("accessControl.pass.detail")}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6 lg:grid-cols-2">
        <form
          className="grid items-start gap-4 sm:grid-cols-[1fr_1fr_auto]"
          onSubmit={(e) => {
            e.preventDefault()
            const nfc_id = tarjeta.trim()
            if (!nfc_id && !miembro) return campo.current?.focus()
            pasar.mutate(nfc_id ? { nfc_id } : { member_id: miembro!.id })
            setTarjeta("")
            setMiembro(null)
            campo.current?.focus()
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="tarjeta">{t("accessControl.pass.card")}</Label>
            <Input id="tarjeta" ref={campo} autoComplete="off" placeholder={t("accessControl.pass.cardPlaceholder")} value={tarjeta} onChange={(e) => setTarjeta(e.target.value)} />
          </div>
          <ElegirMiembro valor={miembro} alCambiar={setMiembro} etiqueta={t("accessControl.pass.member")} />
          <Button type="submit" className="sm:mt-[22px]" disabled={pasar.isPending || (!tarjeta.trim() && !miembro)}>
            {t("accessControl.pass.button")}
          </Button>
        </form>
        <div aria-live="assertive" className="lg:min-h-16">
          {r && !pasar.isPending && (
            <div
              className={cn(
                "flex items-center gap-4 rounded-md border p-4",
                r.access_granted ? "border-green-600/40 bg-green-50 dark:bg-green-950/40" : "border-red-600/40 bg-red-50 dark:bg-red-950/40",
              )}
            >
              <Icono className={cn("h-6 w-6 shrink-0", r.access_granted ? "text-green-700 dark:text-green-400" : "text-red-700 dark:text-red-400")} aria-hidden />
              <div>
                <p className="font-semibold">
                  {r.access_granted
                    ? t(r.kind === "exit" ? "accessControl.pass.exit" : "accessControl.pass.entry", { name: r.name })
                    : r.reason === "unknown_card"
                      ? t("accessControl.reasons.unknown_card")
                      : t("accessControl.pass.denied", { name: r.name })}
                </p>
                <p className="text-sm text-muted-foreground">
                  {r.repeated
                    ? t("accessControl.pass.repeated")
                    : !r.access_granted
                      ? r.reason && r.reason !== "unknown_card" && t(`accessControl.reasons.${r.reason}`)
                      : r.kind === "exit"
                        ? t("accessControl.pass.exitDetail", { minutes: r.minutes ?? 0 })
                        : r.end_date && t("accessControl.pass.entryDetail", { plan: r.plan ?? "", date: fecha(r.end_date) })}
                </p>
              </div>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
