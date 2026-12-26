"use client"

import { ChevronLeft, ChevronRight, Pencil, Plus, Trash, Users, X } from "lucide-react"
import { useState } from "react"
import { ElegirMiembro } from "@/components/elegir-miembro"
import { EstadoTexto } from "@/components/estado-texto"
import { CampoLargo, CampoNumero, CampoSiNo, CampoTexto, Confirmar, Formulario, useCampos, type Pregunta } from "@/components/formulario"
import { Acciones, Buscador, Encabezado, Estado, Filtro, Tabla, Vacio } from "@/components/tabla"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { pedir } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import { useAccion, useDatos } from "@/lib/datos"
import { hoy, masDias, useLanguage } from "@/lib/idioma"
import { DIAS, type Clase, type Evento, type Miembro, type Reserva, type SesionClase, type Turno } from "@/lib/tipos"
import { llano } from "@/lib/utils"

type Lista = { titulo: string; detalle: string; ruta: string; dia: string; reservar: object | null }

export default function ClassesPage() {
  const { t } = useLanguage()
  const { user } = useAuth()
  const nivel = user?.level ?? 0
  const [tab, setTab] = useState("list")
  const [formulario, setFormulario] = useState<{ que: "clase"; de?: Clase } | { que: "evento"; de?: Evento } | null>(null)
  const [lista, setLista] = useState<Lista | null>(null)
  const evento = tab === "events"
  return (
    <div className="space-y-4">
      <Encabezado titulo={t("classes.title")}>
        {nivel >= 3 && (
          <Button onClick={() => setFormulario({ que: evento ? "evento" : "clase" })}>
            <Plus className="mr-2 h-4 w-4" aria-hidden />
            {t(evento ? "events.add" : "classes.add")}
          </Button>
        )}
      </Encabezado>
      <Tabs value={tab} onValueChange={setTab} className="space-y-4">
        <TabsList>
          {(["list", "week", "events"] as const).map((x) => (
            <TabsTrigger key={x} value={x}>
              {t(`classes.tabs.${x}`)}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="list">
          <Clases nivel={nivel} editar={(de) => setFormulario({ que: "clase", de })} />
        </TabsContent>
        <TabsContent value="week">
          <Semana ver={setLista} />
        </TabsContent>
        <TabsContent value="events">
          <Eventos nivel={nivel} editar={(de) => setFormulario({ que: "evento", de })} ver={setLista} />
        </TabsContent>
      </Tabs>
      {formulario?.que === "clase" && <FormClase clase={formulario.de} cerrar={() => setFormulario(null)} />}
      {formulario?.que === "evento" && <FormEvento evento={formulario.de} cerrar={() => setFormulario(null)} />}
      {lista && <Inscritos lista={lista} nivel={nivel} cerrar={() => setLista(null)} />}
    </div>
  )
}

function Clases({ nivel, editar }: { nivel: number; editar: (c: Clase) => void }) {
  const { t } = useLanguage()
  const clases = useDatos<Clase[]>("/classes")
  const [buscar, setBuscar] = useState("")
  const [filtro, setFiltro] = useState<"all" | "active" | "cancelled">("all")
  const [pregunta, setPregunta] = useState<Pregunta | null>(null)
  const quitar = useAccion((id: string) => pedir("DELETE", `/classes/delete/${id}`), t("classes.deleted"))
  const pasa = (c: Clase) => (filtro === "all" || c.status === (filtro === "active")) && llano(`${c.name} ${c.instructor} ${c.location}`).includes(llano(buscar.trim()))
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("classes.tabs.list")}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <Buscador valor={buscar} alCambiar={setBuscar} texto={t("classes.search")} />
          <Filtro
            nombre={t("classes.table.status")}
            valor={filtro}
            alCambiar={setFiltro}
            opciones={(["all", "active", "cancelled"] as const).map((f) => [f, t(`classes.filter.${f}`)])}
          />
        </div>
        <Estado consulta={clases} alto={8}>
          {(todas) => (
            <Tabla
              filas={todas.filter(pasa)}
              vacio={t(todas.length ? "common.noResults" : "classes.none")}
              columnas={[
                {
                  titulo: t("classes.table.name"),
                  tipo: "fuerte",
                  ver: (c) => (
                    <>
                      {c.name}
                      <span className="hidden max-w-xs text-xs font-normal md:block text-muted-foreground">{c.description}</span>
                    </>
                  ),
                },
                { titulo: t("classes.table.instructor"), ver: (c) => c.instructor, extra: true },
                {
                  titulo: t("classes.table.sessions"),
                  ver: (c) => (
                    <ul className="text-sm">
                      {c.sessions.map((s) => (
                        <li key={s.day + s.start_time} className="whitespace-nowrap">
                          {t(`days.${s.day}`)} {s.start_time}
                          <span className="hidden sm:inline"> – {s.end_time}</span>
                        </li>
                      ))}
                    </ul>
                  ),
                },
                { titulo: t("classes.table.capacity"), ver: (c) => c.capacity, extra: true },
                { titulo: t("classes.table.location"), ver: (c) => c.location, extra: true },
                { titulo: t("classes.table.status"), ver: (c) => <EstadoTexto tono={c.status ? "bien" : "nada"}>{t(c.status ? "classes.status.active" : "classes.status.cancelled")}</EstadoTexto>, extra: true },
                ...(nivel >= 3
                  ? [
                      {
                        titulo: t("common.actions"),
                        tipo: "final" as const,
                        ver: (c: Clase) => (
                          <Acciones
                            titulo={c.name}
                            acciones={[
                              { texto: t("common.edit"), icono: Pencil, hacer: () => editar(c) },
                              {
                                texto: t("common.delete"),
                                icono: Trash,
                                grave: true,
                                hacer: () =>
                                  setPregunta({
                                    titulo: t("classes.deleteTitle", { name: c.name }),
                                    detalle: t("classes.deleteDetail"),
                                    boton: t("common.delete"),
                                    hacer: () => quitar.mutateAsync(c.id),
                                  }),
                              },
                            ]}
                          />
                        ),
                      },
                    ]
                  : []),
              ]}
            />
          )}
        </Estado>
        <Confirmar pregunta={pregunta} cerrar={() => setPregunta(null)} />
      </CardContent>
    </Card>
  )
}

const lunesDe = (dia: string) => masDias(dia, -((new Date(`${dia}T00:00:00Z`).getUTCDay() + 6) % 7))

function Semana({ ver }: { ver: (l: Lista) => void }) {
  const { t, fecha } = useLanguage()
  const [lunes, setLunes] = useState(() => lunesDe(hoy()))
  const turnos = useDatos<Turno[]>(`/schedule?start=${lunes}&days=7`)
  const dias = DIAS.map((nombre, i) => ({ nombre, dia: masDias(lunes, i) }))
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <CardTitle>
          {fecha(lunes, { day: "numeric", month: "long" })} – {fecha(masDias(lunes, 6), { day: "numeric", month: "long" })}
        </CardTitle>
        <div className="flex gap-2">
          <Button variant="outline" size="icon" aria-label={t("classes.previousWeek")} onClick={() => setLunes(masDias(lunes, -7))}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="outline" onClick={() => setLunes(lunesDe(hoy()))}>
            {t("common.today")}
          </Button>
          <Button variant="outline" size="icon" aria-label={t("classes.nextWeek")} onClick={() => setLunes(masDias(lunes, 7))}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <Estado consulta={turnos} alto={8}>
          {(lista) => (
            <div className="grid gap-4 lg:grid-cols-7 lg:gap-2">
              {dias.map(({ nombre, dia }) => {
                const suyos = lista.filter((x) => x.date === dia)
                return (
                  <section key={dia} aria-label={t(`days.${nombre}`)}>
                    <h3 className={`mb-2 border-b pb-2 text-sm font-medium ${dia === hoy() ? "border-orange-500 text-orange-600 dark:text-orange-500" : ""}`}>
                      {t(`days.${nombre}`)} {Number(dia.slice(8))}
                    </h3>
                    {!suyos.length && <p className="text-xs text-muted-foreground">{t("classes.noSessions")}</p>}
                    <div className="space-y-2">
                      {suyos.map((x) => (
                        <button
                          key={x.class_id + x.start_time}
                          className="w-full rounded-md border p-2 text-left text-sm transition-colors hover:border-orange-500"
                          onClick={() =>
                            ver({
                              titulo: t("classes.attendees", { name: x.name }),
                              detalle: `${fecha(dia, { weekday: "long", day: "numeric", month: "long" })}, ${x.start_time} – ${x.end_time}`,
                              ruta: `/reservations?class_id=${x.class_id}&day=${dia}&start_time=${x.start_time}`,
                              dia,
                              reservar: x.started || x.taken >= x.capacity ? null : { class_id: x.class_id, reservation_date: dia, start_time: x.start_time },
                            })
                          }
                        >
                          <span className="block text-xs text-muted-foreground">
                            {x.start_time} – {x.end_time}
                          </span>
                          <span className="block font-medium">{x.name}</span>
                          <span className="block text-xs text-muted-foreground">{x.instructor}</span>
                          <span className={`mt-1 block text-xs ${x.taken >= x.capacity ? "font-medium text-orange-600 dark:text-orange-500" : "text-muted-foreground"}`}>
                            {x.taken >= x.capacity ? t("classes.full") : t("classes.taken", { taken: x.taken, capacity: x.capacity })}
                          </span>
                        </button>
                      ))}
                    </div>
                  </section>
                )
              })}
            </div>
          )}
        </Estado>
      </CardContent>
    </Card>
  )
}

function Eventos({ nivel, editar, ver }: { nivel: number; editar: (e: Evento) => void; ver: (l: Lista) => void }) {
  const { t, bs, fecha, hora } = useLanguage()
  const eventos = useDatos<Evento[]>("/events")
  const [pregunta, setPregunta] = useState<Pregunta | null>(null)
  const quitar = useAccion((id: string) => pedir("DELETE", `/events/delete/${id}`), t("events.deleted"))
  const enLaPaz = (instante: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date(instante))
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("classes.tabs.events")}</CardTitle>
      </CardHeader>
      <CardContent>
        <Estado consulta={eventos}>
          {(lista) => (
            <Tabla
              filas={lista}
              vacio={t("events.none")}
              columnas={[
                {
                  titulo: t("events.table.name"),
                  tipo: "fuerte",
                  ver: (e) => (
                    <>
                      {e.name}
                      <span className="block text-xs font-normal text-muted-foreground">{[e.event_type, e.organizer, e.location].filter(Boolean).join(", ")}</span>
                    </>
                  ),
                },
                {
                  titulo: t("events.table.date"),
                  ver: (e) => (
                    <>
                      <span className="whitespace-nowrap">{fecha(e.start_time)}</span>
                      <span className="block whitespace-nowrap text-xs text-muted-foreground">
                        {hora(e.start_time)} – {hora(e.end_time)}
                      </span>
                    </>
                  ),
                },
                { titulo: t("events.table.price"), ver: (e) => (e.price ? bs(e.price) : t("events.free")), extra: true },
                { titulo: t("events.table.taken"), ver: (e) => t("classes.taken", { taken: e.taken, capacity: e.capacity }), extra: true },
                {
                  titulo: t("events.table.status"),
                  extra: true,
                  ver: (e) =>
                    !e.status ? (
                      <EstadoTexto tono="mal">{t("classes.status.cancelled")}</EstadoTexto>
                    ) : e.started ? (
                      <EstadoTexto tono="nada">{t(Date.parse(e.end_time) < Date.now() ? "events.finished" : "client.began")}</EstadoTexto>
                    ) : (
                      <EstadoTexto tono="bien">{t("classes.status.active")}</EstadoTexto>
                    ),
                },
                {
                  titulo: t("common.actions"),
                  tipo: "final",
                  ver: (e) => (
                    <Acciones
                      titulo={e.name}
                      acciones={[
                        {
                          texto: t("events.table.taken"),
                          icono: Users,
                          hacer: () =>
                            ver({
                              titulo: t("events.attendees", { name: e.name }),
                              detalle: `${fecha(e.start_time)}, ${hora(e.start_time)}`,
                              ruta: `/reservations?event_id=${e.id}`,
                              dia: enLaPaz(e.start_time),
                              reservar: e.started || !e.status || e.taken >= e.capacity ? null : { event_id: e.id },
                            }),
                        },
                        nivel >= 3 && { texto: t("common.edit"), icono: Pencil, hacer: () => editar(e) },
                        nivel >= 3 && {
                          texto: t("common.delete"),
                          icono: Trash,
                          grave: true,
                          hacer: () =>
                            setPregunta({
                              titulo: t("classes.deleteTitle", { name: e.name }),
                              detalle: t("events.deleteDetail"),
                              boton: t("common.delete"),
                              hacer: () => quitar.mutateAsync(e.id),
                            }),
                        },
                      ]}
                    />
                  ),
                },
              ]}
            />
          )}
        </Estado>
        <Confirmar pregunta={pregunta} cerrar={() => setPregunta(null)} />
      </CardContent>
    </Card>
  )
}

/** Quiénes reservaron: se marca quién vino y se anota a alguien en recepción. */
function Inscritos({ lista, nivel, cerrar }: { lista: Lista; nivel: number; cerrar: () => void }) {
  const { t } = useLanguage()
  const reservas = useDatos<Reserva[]>(lista.ruta)
  const [miembro, setMiembro] = useState<Miembro | null>(null)
  const marcar = useAccion(({ id, attended }: { id: string; attended: boolean }) => pedir("POST", `/reservations/${id}/attendance`, { attended }))
  const cancelar = useAccion((id: string) => pedir("POST", `/reservations/${id}/cancel`), t("client.reservationCancelled"))
  const reservar = useAccion(() => pedir("POST", "/reservations/create", { ...lista.reservar, member_id: miembro?.id ?? null }), t("classes.booked"))
  const llego = lista.dia <= hoy()
  return (
    <Dialog open onOpenChange={(si) => !si && cerrar()}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>{lista.titulo}</DialogTitle>
          <DialogDescription>{lista.detalle}</DialogDescription>
        </DialogHeader>
        <Estado consulta={reservas} vacio={(d) => !d.some((r) => r.status !== "cancelled") && <Vacio>{t("classes.noAttendees")}</Vacio>}>
          {(d) => (
            <ul className="max-h-80 divide-y overflow-y-auto">
              {d
                .filter((r) => r.status !== "cancelled")
                .map((r) => (
                  <li key={r.id} className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm">
                    <span>{r.member_name}</span>
                    <span className="flex items-center gap-2">
                      {r.status === "paying" ? (
                        <span className="text-muted-foreground">{t("client.paying")}</span>
                      ) : (
                        <>
                          {llego && (
                            <>
                              <Checkbox
                                id={r.id}
                                checked={r.status === "completed"}
                                disabled={marcar.isPending}
                                onCheckedChange={(si) => marcar.mutate({ id: r.id, attended: si === true })}
                              />
                              <Label htmlFor={r.id} className="font-normal">
                                {t("classes.attended")}
                                <span className="sr-only">: {r.member_name}</span>
                              </Label>
                            </>
                          )}
                          {nivel >= 2 && lista.dia >= hoy() && r.status === "active" && (
                            <Button variant="ghost" size="icon" className="h-8 w-8" disabled={cancelar.isPending} aria-label={`${t("client.cancelReservation")}: ${r.member_name}`} onClick={() => cancelar.mutate(r.id)}>
                              <X className="h-4 w-4" />
                            </Button>
                          )}
                        </>
                      )}
                    </span>
                  </li>
                ))}
            </ul>
          )}
        </Estado>
        {nivel >= 2 && lista.reservar && (
          <form
            className="flex items-start gap-2 border-t pt-4"
            onSubmit={(e) => {
              e.preventDefault()
              reservar.mutate(undefined, { onSuccess: () => setMiembro(null) })
            }}
          >
            <ElegirMiembro className="min-w-0 flex-1" valor={miembro} alCambiar={setMiembro} etiqueta={t("classes.book")} />
            <Button type="submit" className="mt-[22px]" disabled={!miembro || reservar.isPending}>
              {t("classes.bookButton")}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

function FormClase({ clase, cerrar }: { clase?: Clase; cerrar: () => void }) {
  const { t } = useLanguage()
  const { datos, setDatos, campo } = useCampos({
    name: clase?.name ?? "",
    instructor: clase?.instructor ?? "",
    capacity: String(clase?.capacity ?? 20),
    location: clase?.location ?? "",
    description: clase?.description ?? "",
    status: clase?.status ?? true,
  })
  const [sesiones, setSesiones] = useState<SesionClase[]>(clase?.sessions ?? [{ day: "Monday", start_time: "08:00", end_time: "09:00" }])
  const cambiar = (i: number, x: Partial<SesionClase>) => setSesiones(sesiones.map((s, j) => (i === j ? { ...s, ...x } : s)))
  const guardar = useAccion(
    () => {
      const cuerpo = { ...datos, capacity: Number(datos.capacity), sessions: sesiones }
      return pedir<{ cancelled_reservations?: number }>(clase ? "PATCH" : "POST", clase ? `/classes/update/${clase.id}` : "/classes/create", cuerpo)
    },
    (r) => (clase ? (r.cancelled_reservations ? t("classes.updatedCancelled", { n: r.cancelled_reservations }) : t("classes.updated")) : t("classes.created")),
    true,
  )
  return (
    <Formulario abierto cerrar={cerrar} ancho="sm:max-w-[560px]" titulo={t(clase ? "classes.editClass" : "classes.addClass")} boton={t("classes.form.save")} enviar={() => guardar.mutateAsync()}>
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoTexto {...campo("name")} etiqueta={t("classes.form.name")} required minLength={3} />
        <CampoTexto {...campo("instructor")} etiqueta={t("classes.form.instructor")} required minLength={3} />
        <CampoNumero {...campo("capacity")} etiqueta={t("classes.form.capacity")} min={1} step={1} />
        <CampoTexto {...campo("location")} etiqueta={t("classes.form.location")} />
      </div>
      <CampoLargo {...campo("description")} etiqueta={t("classes.form.description")} rows={2} required />
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">{t("classes.form.sessions")}</legend>
        {sesiones.map((s, i) => (
          <div key={i} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-2">
            <Select value={s.day} onValueChange={(v) => cambiar(i, { day: v as SesionClase["day"] })}>
              <SelectTrigger aria-label={t("classes.form.day")} className="min-w-0">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DIAS.map((d) => (
                  <SelectItem key={d} value={d}>
                    {t(`days.${d}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input type="time" required className="w-[92px] px-2 sm:w-28" aria-label={t("classes.form.from")} value={s.start_time} onChange={(e) => cambiar(i, { start_time: e.target.value })} />
            <Input type="time" required className="w-[92px] px-2 sm:w-28" aria-label={t("classes.form.to")} value={s.end_time} onChange={(e) => cambiar(i, { end_time: e.target.value })} />
            <Button type="button" variant="ghost" size="icon" className="h-9 w-9" disabled={sesiones.length === 1} aria-label={t("common.remove")} onClick={() => setSesiones(sesiones.filter((_, j) => j !== i))}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" onClick={() => setSesiones([...sesiones, sesiones[sesiones.length - 1]])}>
          <Plus className="mr-2 h-4 w-4" aria-hidden />
          {t("classes.form.addSession")}
        </Button>
      </fieldset>
      {clase && <CampoSiNo etiqueta={t("classes.form.active")} ayuda={t("classes.form.activeHelp")} valor={datos.status} alCambiar={(status) => setDatos({ ...datos, status })} />}
    </Formulario>
  )
}

function FormEvento({ evento, cerrar }: { evento?: Evento; cerrar: () => void }) {
  const { t, hora } = useLanguage()
  const dia = (i: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date(i))
  const { datos, setDatos, campo } = useCampos({
    name: evento?.name ?? "",
    organizer: evento?.organizer ?? "",
    event_type: evento?.event_type ?? "",
    description: evento?.description ?? "",
    location: evento?.location ?? "",
    capacity: String(evento?.capacity ?? 30),
    price: String(evento?.price ?? 0),
    dia: evento ? dia(evento.start_time) : masDias(hoy(), 7),
    start_time: evento ? hora(evento.start_time) : "10:00",
    end_time: evento ? hora(evento.end_time) : "12:00",
    status: evento?.status ?? true,
  })
  const guardar = useAccion(
    () => {
      const { dia, start_time, end_time, ...resto } = datos
      // Las horas del gimnasio son siempre las de La Paz, sin importar dónde esté el equipo.
      const cuerpo = { ...resto, capacity: Number(datos.capacity), price: Number(datos.price), start_time: `${dia}T${start_time}:00-04:00`, end_time: `${dia}T${end_time}:00-04:00` }
      return pedir(evento ? "PATCH" : "POST", evento ? `/events/update/${evento.id}` : "/events/create", cuerpo)
    },
    t(evento ? "events.updated" : "events.created"),
    true,
  )
  return (
    <Formulario abierto cerrar={cerrar} ancho="sm:max-w-[560px]" titulo={t(evento ? "events.editEvent" : "events.addEvent")} boton={t("events.form.save")} enviar={() => guardar.mutateAsync()}>
      <CampoTexto {...campo("name")} etiqueta={t("events.form.name")} required minLength={3} />
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoTexto {...campo("organizer")} etiqueta={t("events.form.organizer")} required minLength={3} />
        <CampoTexto {...campo("event_type")} etiqueta={t("events.form.type")} placeholder={t("events.form.typeExample")} maxLength={30} />
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <CampoTexto {...campo("dia")} etiqueta={t("events.form.date")} type="date" required className="col-span-2 sm:col-span-1" />
        <CampoTexto {...campo("start_time")} etiqueta={t("events.form.from")} type="time" required />
        <CampoTexto {...campo("end_time")} etiqueta={t("events.form.to")} type="time" required />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <CampoNumero {...campo("capacity")} etiqueta={t("classes.form.capacity")} min={1} step={1} />
        <CampoTexto {...campo("location")} etiqueta={t("classes.form.location")} className="sm:col-span-2" />
      </div>
      <CampoNumero {...campo("price")} etiqueta={t("events.form.price")} ayuda={t("events.form.priceHelp")} step={0.01} />
      <CampoLargo {...campo("description")} etiqueta={t("classes.form.description")} rows={2} required />
      {evento && <CampoSiNo etiqueta={t("classes.form.active")} ayuda={t("events.form.activeHelp")} valor={datos.status} alCambiar={(status) => setDatos({ ...datos, status })} />}
    </Formulario>
  )
}
