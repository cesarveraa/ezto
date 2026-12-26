"use client"

import { useState } from "react"
import { Confirmar, type Pregunta } from "@/components/formulario"
import { Estado, Vacio } from "@/components/tabla"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { pedir } from "@/lib/api"
import { useAccion, useDatos } from "@/lib/datos"
import { hoy, masDias, useLanguage } from "@/lib/idioma"
import type { Evento, Turno } from "@/lib/tipos"
import { cn } from "@/lib/utils"

export default function SchedulePage() {
  const { t, bs, fecha, hora } = useLanguage()
  const [dia, setDia] = useState(hoy)
  const [pregunta, setPregunta] = useState<Pregunta | null>(null)
  const turnos = useDatos<Turno[]>(`/schedule?start=${hoy()}&days=14`, { cada: 30_000 })
  const eventos = useDatos<Evento[]>("/events")
  const reservar = useAccion((x: object) => pedir("POST", "/reservations/create", x), t("classes.booked"))
  const cancelar = useAccion((id: string) => pedir("POST", `/reservations/${id}/cancel`), t("client.reservationCancelled"))
  const soltar = (id: string, name: string, pagado: number) =>
    setPregunta({
      titulo: t("client.cancelTitle", { name }),
      detalle: pagado ? t("client.cancelDetailPaid", { amount: bs(pagado) }) : t("client.cancelDetail"),
      boton: t("client.cancelReservation"),
      hacer: () => cancelar.mutateAsync(id),
    })
  const dias = Array.from({ length: 14 }, (_, i) => masDias(hoy(), i))
  const proximos = eventos.data?.filter((e) => e.status && !e.started) ?? []
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{t("client.schedule")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t("client.scheduleHelp")}</p>
      </div>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
        {dias.map((d) => (
          <button
            key={d}
            aria-pressed={d === dia}
            onClick={() => setDia(d)}
            className={cn(
              "flex h-16 w-14 shrink-0 flex-col items-center justify-center rounded-md border text-sm transition-colors",
              d === dia ? "border-orange-500 bg-orange-500 text-white" : "hover:border-orange-500",
            )}
          >
            <span className="text-xs">{d === hoy() ? t("common.today") : fecha(d, { weekday: "short" })}</span>
            <span className="text-lg font-bold">{Number(d.slice(8))}</span>
          </button>
        ))}
      </div>
      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle className="first-letter:uppercase">{fecha(dia, { weekday: "long", day: "numeric", month: "long" })}</CardTitle>
        </CardHeader>
        <CardContent>
          <Estado consulta={turnos} alto={5} vacio={(l) => !l.some((x) => x.date === dia) && <Vacio>{t("classes.noSessions")}</Vacio>}>
            {(lista) => (
              <ul className="divide-y">
                {lista
                  .filter((x) => x.date === dia)
                  .map((x) => (
                    <li key={x.class_id + x.start_time} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div className="flex min-w-0 gap-4">
                        <span className="w-12 pt-0.5 text-sm font-medium tabular-nums">{x.start_time}</span>
                        <div>
                          <p className="font-medium">{x.name}</p>
                          <p className="text-sm text-muted-foreground">
                            {[x.instructor, x.location].filter(Boolean).join(", ")}
                          </p>
                          <p className="text-xs text-muted-foreground">{t("classes.taken", { taken: x.taken, capacity: x.capacity })}</p>
                        </div>
                      </div>
                      {x.started ? (
                        <span className="text-sm text-muted-foreground">{t("client.began")}</span>
                      ) : x.reservation_id ? (
                        <Button variant="outline" onClick={() => soltar(x.reservation_id!, x.name, 0)}>
                          {t("client.cancelReservation")}
                        </Button>
                      ) : (
                        <Button disabled={x.taken >= x.capacity || reservar.isPending} onClick={() => reservar.mutate({ class_id: x.class_id, reservation_date: x.date, start_time: x.start_time })}>
                          {t(x.taken >= x.capacity ? "classes.full" : "client.reserve")}
                        </Button>
                      )}
                    </li>
                  ))}
              </ul>
            )}
          </Estado>
        </CardContent>
      </Card>
      {proximos.length > 0 && (
        <section className="max-w-3xl space-y-3">
          <h2 className="text-xl font-semibold">{t("client.eventsTitle")}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {proximos.map((e) => (
              <Card key={e.id} className="flex flex-col">
                <CardHeader className="pb-3">
                  <CardTitle className="text-lg">{e.name}</CardTitle>
                  <p className="text-sm text-muted-foreground">
                    {fecha(e.start_time, { weekday: "long", day: "numeric", month: "long" })}, {hora(e.start_time)}
                  </p>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col justify-between gap-4 text-sm">
                  <p>{e.description}</p>
                  {e.reservation_id ? (
                    <Button variant="outline" onClick={() => soltar(e.reservation_id!, e.name, e.price)}>
                      {t("client.cancelReservation")}
                    </Button>
                  ) : (
                    <Button
                      disabled={e.taken >= e.capacity || reservar.isPending}
                      onClick={() =>
                        e.price
                          ? setPregunta({
                              titulo: t("client.enrollTitle", { name: e.name }),
                              detalle: t("client.enrollDetail", { price: bs(e.price) }),
                              boton: t("client.enroll"),
                              hacer: () => reservar.mutateAsync({ event_id: e.id }),
                              normal: true,
                            })
                          : reservar.mutate({ event_id: e.id })
                      }
                    >
                      {e.taken >= e.capacity ? t("classes.full") : e.price ? t("client.enrollPaid", { price: bs(e.price) }) : t("client.enroll")}
                    </Button>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      )}
      <Confirmar pregunta={pregunta} cerrar={() => setPregunta(null)} />
    </div>
  )
}
