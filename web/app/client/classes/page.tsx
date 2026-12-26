"use client"

import Link from "next/link"
import { useState } from "react"
import { EstadoTexto } from "@/components/estado-texto"
import { Confirmar, type Pregunta } from "@/components/formulario"
import { Estado } from "@/components/tabla"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { pedir } from "@/lib/api"
import { useAccion, useDatos } from "@/lib/datos"
import { hoy, useLanguage } from "@/lib/idioma"
import type { Reserva } from "@/lib/tipos"

export default function MyReservationsPage() {
  const { t, bs, fecha } = useLanguage()
  const reservas = useDatos<Reserva[]>("/reservations")
  const [pregunta, setPregunta] = useState<Pregunta | null>(null)
  const cancelar = useAccion((id: string) => pedir("POST", `/reservations/${id}/cancel`), t("client.reservationCancelled"))
  const ahora = `${hoy()} ${new Intl.DateTimeFormat("en-GB", { timeZone: "America/La_Paz", hour: "2-digit", minute: "2-digit" }).format(new Date())}`
  const cuando = (r: Reserva) => `${r.reservation_date} ${r.start_time}`
  const fila = (r: Reserva, derecha: React.ReactNode) => (
    <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div>
        <p className="font-medium">{r.name}</p>
        <p className="text-sm text-muted-foreground">
          {fecha(r.reservation_date, { weekday: "long", day: "numeric", month: "long" })}, {r.start_time}
          {r.location && `, ${r.location}`}
        </p>
      </div>
      {derecha}
    </li>
  )
  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-bold tracking-tight">{t("client.classes")}</h1>
      <Estado consulta={reservas} alto={6}>
        {(todas) => {
          const proximas = todas.filter((r) => ["active", "paying"].includes(r.status) && cuando(r) >= ahora).sort((a, b) => cuando(a).localeCompare(cuando(b)))
          const pasadas = todas.filter((r) => r.status === "cancelled" || cuando(r) < ahora)
          return (
            <>
              <Card className="max-w-3xl">
                <CardHeader>
                  <CardTitle>{t("client.upcoming")}</CardTitle>
                </CardHeader>
                <CardContent>
                  {proximas.length ? (
                    <ul className="divide-y">
                      {proximas.map((r) =>
                        fila(
                          r,
                          r.status === "paying" ? (
                            <EstadoTexto tono="aviso">{t("client.paying")}</EstadoTexto>
                          ) : (
                            <Button
                              variant="outline"
                              onClick={() =>
                                setPregunta({
                                  titulo: t("client.cancelTitle", { name: r.name }),
                                  detalle: r.paid ? t("client.cancelDetailPaid", { amount: bs(r.paid) }) : t("client.cancelDetail"),
                                  boton: t("client.cancelReservation"),
                                  hacer: () => cancelar.mutateAsync(r.id),
                                })
                              }
                            >
                              {t("client.cancelReservation")}
                            </Button>
                          ),
                        ),
                      )}
                    </ul>
                  ) : (
                    <div className="space-y-3 py-6 text-center text-sm text-muted-foreground">
                      <p>{t("client.noUpcoming")}</p>
                      <Button asChild>
                        <Link href="/client/schedule">{t("client.dashboard.seeSchedule")}</Link>
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
              {pasadas.length > 0 && (
                <Card className="max-w-3xl">
                  <CardHeader>
                    <CardTitle>{t("client.past")}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ul className="divide-y">
                      {pasadas.slice(0, 15).map((r) =>
                        fila(
                          r,
                          <EstadoTexto tono={r.status === "completed" ? "bien" : "nada"}>
                            {t(r.status === "completed" ? "client.attended" : r.status === "cancelled" ? "classes.status.cancelled" : "client.missed")}
                          </EstadoTexto>,
                        ),
                      )}
                    </ul>
                  </CardContent>
                </Card>
              )}
            </>
          )
        }}
      </Estado>
      <Confirmar pregunta={pregunta} cerrar={() => setPregunta(null)} />
    </div>
  )
}
