"use client"

import { Copy, CreditCard, Nfc, Pencil, Plus, Trash, Undo2, Wallet } from "lucide-react"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { EstadoTexto } from "@/components/estado-texto"
import { CampoNumero, CampoOpcion, CampoTexto, Confirmar, Formulario, useCampos, type Pregunta } from "@/components/formulario"
import { Acciones, Buscador, Encabezado, Estado, Filtro, Paginas, Tabla } from "@/components/tabla"
import { METODOS, VenderPlan } from "@/components/vender-plan"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { pedir } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import { useAccion, useDatos } from "@/lib/datos"
import { hoy, useLanguage } from "@/lib/idioma"
import type { Metodo, Miembro } from "@/lib/tipos"
import { llano } from "@/lib/utils"

const POR_PAGINA = 15
const FILTROS = ["all", "active", "expired", "noCard", "suspended"] as const
type Ventana = { que: "form"; de?: Miembro } | { que: "vender" | "tarjeta" | "topup" | "withdraw"; de: Miembro }


const vigente = (m: Miembro) => m.end_date !== null && m.end_date >= hoy()

export default function MembersPage() {
  const { t, bs, fecha } = useLanguage()
  const { user } = useAuth()
  const nivel = user?.level ?? 0
  const miembros = useDatos<Miembro[]>("/members")
  const [buscar, setBuscar] = useState("")
  const [filtro, setFiltro] = useState<(typeof FILTROS)[number]>("all")
  const [pagina, setPagina] = useState(1)
  const [ventana, setVentana] = useState<Ventana | null>(null)
  const [pregunta, setPregunta] = useState<Pregunta | null>(null)
  const quitar = useAccion((id: string) => pedir("DELETE", `/members/delete/${id}`), t("members.deleted"))

  const pasa = (m: Miembro) =>
    ({ all: true, active: vigente(m), expired: m.end_date !== null && !vigente(m), noCard: !m.nfc_id, suspended: m.status === "suspendido" })[filtro] &&
    llano(`${m.name} ${m.email} ${m.number}`).includes(llano(buscar.trim()))
  const cerrar = () => setVentana(null)

  return (
    <div className="space-y-4">
      <Encabezado titulo={t("members.title")}>
        {nivel >= 2 && (
          <Button onClick={() => setVentana({ que: "form" })}>
            <Plus className="mr-2 h-4 w-4" aria-hidden />
            {t("members.add")}
          </Button>
        )}
      </Encabezado>
      <Card>
        <CardHeader>
          <CardTitle>{t("members.title")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <Buscador
              valor={buscar}
              alCambiar={(v) => {
                setBuscar(v)
                setPagina(1)
              }}
              texto={t("members.search")}
            />
            <Filtro
              nombre={t("members.table.status")}
              valor={filtro}
              alCambiar={(v) => {
                setFiltro(v)
                setPagina(1)
              }}
              opciones={FILTROS.map((f) => [f, t(`members.filter.${f}`)])}
            />
          </div>
          <Estado consulta={miembros} alto={10}>
            {(todos) => {
              const lista = todos.filter(pasa)
              const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA))
              const actual = Math.min(pagina, paginas)
              return (
                <>
                  <Tabla
                    vacio={t(todos.length ? "members.empty" : "members.none")}
                    filas={lista.slice((actual - 1) * POR_PAGINA, actual * POR_PAGINA)}
                    columnas={[
                      {
                        titulo: t("members.table.name"),
                        tipo: "fuerte",
                        ver: (m) => (
                          <>
                            {m.name}
                            <span className="block text-xs font-normal text-muted-foreground">{m.number}</span>
                          </>
                        ),
                      },
                      { titulo: t("members.table.email"), ver: (m) => m.email, extra: true },
                      {
                        titulo: t("members.table.plan"),
                        ver: (m) =>
                          m.plan ? (
                            <>
                              {m.plan}
                              <span className={`block text-xs ${vigente(m) ? "text-muted-foreground" : "text-red-600 dark:text-red-400"}`}>
                                {t(vigente(m) ? "members.until" : "members.expired", { date: fecha(m.end_date!) })}
                              </span>
                            </>
                          ) : (
                            <span className="text-muted-foreground">{t("members.noPlan")}</span>
                          ),
                      },
                      ...(nivel >= 2 ? [{ titulo: t("members.table.balance"), ver: (m: Miembro) => <span className="whitespace-nowrap">{bs(m.balance ?? 0)}</span>, extra: true }] : []),
                      { titulo: t("members.table.card"), ver: (m) => (m.nfc_id ? <Nfc className="h-4 w-4 text-green-600 dark:text-green-400" aria-label={t("common.yes")} /> : <span className="text-muted-foreground">{t("common.no")}</span>), extra: true },
                      {
                        titulo: t("members.table.status"),
                        ver: (m) => <EstadoTexto tono={({ activo: "bien", inactivo: "nada", suspendido: "mal" } as const)[m.status]}>{t(`members.status.${m.status}`)}</EstadoTexto>,
                        extra: true,
                      },
                      { titulo: t("members.table.joinDate"), ver: (m) => <span className="whitespace-nowrap">{fecha(m.join_date)}</span>, extra: true },
                      {
                        titulo: t("common.actions"),
                        tipo: "final",
                        ver: (m) => (
                          <Acciones
                            titulo={m.name}
                            acciones={[
                              nivel >= 2 && { texto: t("members.actions.sell"), icono: CreditCard, hacer: () => setVentana({ que: "vender", de: m }) },
                              nivel >= 2 && { texto: t("members.actions.topup"), icono: Wallet, hacer: () => setVentana({ que: "topup", de: m }) },
                              nivel >= 2 && (m.balance ?? 0) > 0 && { texto: t("members.actions.withdraw"), icono: Undo2, hacer: () => setVentana({ que: "withdraw", de: m }) },
                              nivel >= 2 && { texto: t("members.actions.pair"), icono: Nfc, hacer: () => setVentana({ que: "tarjeta", de: m }) },
                              nivel >= 2 && { texto: t("common.edit"), icono: Pencil, hacer: () => setVentana({ que: "form", de: m }) },
                              {
                                texto: t("members.actions.copyEmail"),
                                icono: Copy,
                                hacer: () => navigator.clipboard.writeText(m.email).then(() => toast.success(t("members.actions.copied"))),
                              },
                              nivel >= 3 && {
                                texto: t("members.actions.delete"),
                                icono: Trash,
                                grave: true,
                                hacer: () =>
                                  setPregunta({
                                    titulo: t("members.deleteTitle", { name: m.name }),
                                    detalle: t("members.deleteDetail"),
                                    boton: t("members.actions.delete"),
                                    hacer: () => quitar.mutateAsync(m.id),
                                  }),
                              },
                            ]}
                          />
                        ),
                      },
                    ]}
                  />
                  <Paginas page={actual} pages={paginas} ir={setPagina} />
                </>
              )
            }}
          </Estado>
        </CardContent>
      </Card>
      {ventana?.que === "form" && <FormMiembro miembro={ventana.de} cerrar={cerrar} />}
      {ventana?.que === "vender" && <VenderPlan miembro={ventana.de} cerrar={cerrar} />}
      {(ventana?.que === "topup" || ventana?.que === "withdraw") && <Saldo que={ventana.que} miembro={ventana.de} cerrar={cerrar} />}
      {ventana?.que === "tarjeta" && <Vincular miembro={ventana.de} cerrar={cerrar} />}
      <Confirmar pregunta={pregunta} cerrar={() => setPregunta(null)} />
    </div>
  )
}

function FormMiembro({ miembro, cerrar }: { miembro?: Miembro; cerrar: () => void }) {
  const { t } = useLanguage()
  const { datos, campo } = useCampos({
    name: miembro?.name ?? "",
    email: miembro?.email ?? "",
    phone: miembro?.phone ?? "",
    status: miembro?.status ?? ("activo" as Miembro["status"]),
    nfc_id: miembro?.nfc_id ?? "",
  })
  const guardar = useAccion(
    () => {
      const cuerpo = { ...datos, nfc_id: datos.nfc_id.trim() || null }
      return miembro ? pedir("PATCH", `/members/update/${miembro.id}`, cuerpo) : pedir("POST", "/members/create", cuerpo)
    },
    t(miembro ? "members.updated" : "members.created"),
    true,
  )
  return (
    <Formulario
      abierto
      cerrar={cerrar}
      titulo={t(miembro ? "members.editMember" : "members.addMember")}
      detalle={miembro ? undefined : t("members.addMemberDescription")}
      boton={t("members.form.save")}
      enviar={() => guardar.mutateAsync()}
    >
      <CampoTexto {...campo("name")} etiqueta={t("members.form.name")} required minLength={3} autoComplete="off" />
      <CampoTexto {...campo("email")} etiqueta={t("members.form.email")} ayuda={miembro ? undefined : t("members.form.emailHelp")} type="email" required autoComplete="off" />
      <CampoTexto {...campo("phone")} etiqueta={t("members.form.phone")} type="tel" autoComplete="off" />
      {miembro && (
        <CampoOpcion {...campo("status")} etiqueta={t("members.form.status")} opciones={(["activo", "inactivo", "suspendido"] as const).map((e) => [e, t(`members.status.${e}`)])} />
      )}
      <CampoTexto {...campo("nfc_id")} etiqueta={t("members.form.nfcCard")} ayuda={t("members.form.nfcHelp")} autoComplete="off" />
    </Formulario>
  )
}

function Saldo({ que, miembro, cerrar }: { que: "topup" | "withdraw"; miembro: Miembro; cerrar: () => void }) {
  const { t, bs } = useLanguage()
  const { datos, campo } = useCampos({ amount: "", method: "efectivo" as Metodo })
  const mover = useAccion(
    () => pedir<{ balance: number }>("POST", `/payments/${que}`, { member_id: miembro.id, amount: Number(datos.amount), method: datos.method }),
    (r) => t(`members.balance.${que}Done`, { amount: bs(r.balance) }),
    true,
  )
  return (
    <Formulario
      abierto
      cerrar={cerrar}
      titulo={t(`members.balance.${que}Title`, { name: miembro.name })}
      detalle={t("members.balance.current", { amount: bs(miembro.balance ?? 0) })}
      boton={t(`members.actions.${que}`)}
      enviar={() => mover.mutateAsync()}
    >
      <CampoNumero {...campo("amount")} etiqueta={t("members.balance.amount")} min={0.01} step={0.01} max={que === "withdraw" ? (miembro.balance ?? 0) : undefined} autoFocus />
      <CampoOpcion {...campo("method")} etiqueta={t("payments.table.method")} opciones={METODOS.filter((m) => m !== "saldo").map((m) => [m, t(`methods.${m}`)])} />
    </Formulario>
  )
}

/** Muestra el código para la app del lector y espera a que la tarjeta quede vinculada. */
function Vincular({ miembro, cerrar }: { miembro: Miembro; cerrar: () => void }) {
  const { t, hora } = useLanguage()
  const { mutate: pedirCodigo, data: codigo } = useAccion(() => pedir<{ pairing_code: string; expires_at: string }>("POST", "/nfc/pairing-code", { member_id: miembro.id }))
  const [ahora, setAhora] = useState(() => Date.now())
  const miembros = useDatos<Miembro[]>("/members", { cada: 3_000 })
  const tarjeta = miembros.data?.find((m) => m.id === miembro.id)?.nfc_id ?? null
  const lista = tarjeta !== null && tarjeta !== miembro.nfc_id
  const vencido = codigo !== undefined && ahora >= Date.parse(codigo.expires_at)

  useEffect(() => {
    pedirCodigo()
    const reloj = setInterval(() => setAhora(Date.now()), 1_000)
    return () => clearInterval(reloj)
  }, [pedirCodigo])

  return (
    <Dialog open onOpenChange={(si) => !si && cerrar()}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>{t("members.pair.title", { name: miembro.name })}</DialogTitle>
          <DialogDescription>{t("members.pair.detail")}</DialogDescription>
        </DialogHeader>
        <div className="min-h-28 py-4 text-center" aria-live="polite">
          {lista ? (
            <p className="flex items-center justify-center gap-2 pt-6 font-medium text-green-700 dark:text-green-400">
              <Nfc className="h-5 w-5" aria-hidden />
              {t("members.pair.done", { card: tarjeta })}
            </p>
          ) : vencido ? (
            <div className="space-y-3">
              <p>{t("members.pair.expired")}</p>
              <Button variant="outline" onClick={() => pedirCodigo()}>
                {t("members.pair.another")}
              </Button>
            </div>
          ) : (
            codigo && (
              <>
                <p className="text-5xl font-bold tabular-nums tracking-widest text-orange-600 dark:text-orange-500">{codigo.pairing_code}</p>
                <p className="mt-3 text-sm text-muted-foreground">{t("members.pair.expires", { time: hora(codigo.expires_at) })}</p>
              </>
            )
          )}
        </div>
        <DialogFooter>
          <Button variant={lista ? "default" : "outline"} onClick={cerrar}>
            {t(lista ? "members.pair.close" : "common.cancel")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
