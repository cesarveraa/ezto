"use client"

import { Ban, Check, Plus, Undo2 } from "lucide-react"
import { useSearchParams } from "next/navigation"
import { useDeferredValue, useState } from "react"
import { EstadoTexto } from "@/components/estado-texto"
import { CampoOpcion, Confirmar, Formulario, useCampos, type Pregunta } from "@/components/formulario"
import { Acciones, Buscador, Encabezado, Estado, Filtro, Paginas, Tabla } from "@/components/tabla"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { METODOS, VenderPlan } from "@/components/vender-plan"
import { pedir } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import { useAccion, useDatos } from "@/lib/datos"
import { useLanguage } from "@/lib/idioma"
import type { Metodo, Pagina, Pago } from "@/lib/tipos"

const FILTROS = ["all", "completed", "pending", "refunded", "cancelled"] as const

export default function PaymentsPage() {
  const { t, bs, fecha, hora } = useLanguage()
  const { user } = useAuth()
  const inicial = useSearchParams().get("status")
  const [buscar, setBuscar] = useState("")
  const buscado = useDeferredValue(buscar.trim())
  const [filtro, setFiltro] = useState<(typeof FILTROS)[number]>(FILTROS.find((f) => f === inicial) ?? "all")
  const [page, setPage] = useState(1)
  const [vendiendo, setVendiendo] = useState(false)
  const [cobrando, setCobrando] = useState<Pago | null>(null)
  const [pregunta, setPregunta] = useState<Pregunta | null>(null)
  const pagos = useDatos<Pagina<Pago>>(`/payments?page=${page}&search=${encodeURIComponent(buscado)}${filtro === "all" ? "" : `&status=${filtro}`}`)
  const anular = useAccion((id: string) => pedir("POST", `/payments/${id}/cancel`), t("payments.cancelled"))
  const devolver = useAccion((id: string) => pedir("POST", `/payments/${id}/refund`), t("payments.refunded"))

  return (
    <div className="space-y-4">
      <Encabezado titulo={t("payments.title")}>
        <Button onClick={() => setVendiendo(true)}>
          <Plus className="mr-2 h-4 w-4" aria-hidden />
          {t("payments.add")}
        </Button>
      </Encabezado>
      <Card>
        <CardHeader>
          <CardTitle>{t("payments.title")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <Buscador
              valor={buscar}
              alCambiar={(v) => {
                setBuscar(v)
                setPage(1)
              }}
              texto={t("payments.search")}
            />
            <Filtro
              nombre={t("payments.table.status")}
              valor={filtro}
              alCambiar={(v) => {
                setFiltro(v)
                setPage(1)
              }}
              opciones={FILTROS.map((f) => [f, t(`payments.filter.${f}`)])}
            />
          </div>
          <Estado consulta={pagos} alto={10}>
            {(d) => (
              <>
                <Tabla
                  filas={d.items}
                  vacio={t("payments.empty")}
                  columnas={[
                    { titulo: t("payments.table.member"), tipo: "fuerte", ver: (p) => p.name },
                    {
                      titulo: t("payments.table.concept"),
                      extra: true,
                      ver: (p) => (
                        <>
                          {p.concept}
                          <span className="block text-xs text-muted-foreground">{t(`payments.category.${p.category}`)}</span>
                        </>
                      ),
                    },
                    { titulo: t("payments.table.method"), ver: (p) => t(`methods.${p.method}`), extra: true },
                    { titulo: t("payments.table.amount"), ver: (p) => <span className="whitespace-nowrap font-medium">{bs(p.amount)}</span> },
                    {
                      titulo: t("payments.table.date"),
                      extra: true,
                      ver: (p) => (
                        <>
                          <span className="whitespace-nowrap">{fecha(p.timestamp)}</span>
                          <span className="block text-xs text-muted-foreground">{hora(p.timestamp)}</span>
                        </>
                      ),
                    },
                    {
                      titulo: t("payments.table.status"),
                      ver: (p) => <EstadoTexto tono={({ completed: "bien", pending: "aviso", refunded: "nada", cancelled: "nada" } as const)[p.status]}>{t(`payments.status.${p.status}`)}</EstadoTexto>,
                    },
                    { titulo: t("payments.table.by"), ver: (p) => p.registered_by, extra: true },
                    {
                      titulo: t("common.actions"),
                      tipo: "final",
                      ver: (p) => (
                        <Acciones
                          titulo={`${p.name}, ${bs(p.amount)}`}
                          acciones={[
                            p.status === "pending" && { texto: t("payments.actions.confirm"), icono: Check, hacer: () => setCobrando(p) },
                            p.status === "pending" && {
                              texto: t("payments.actions.cancel"),
                              icono: Ban,
                              grave: true,
                              hacer: () =>
                                setPregunta({
                                  titulo: t("payments.cancelTitle"),
                                  detalle: t("payments.cancelDetail", { name: p.name }),
                                  boton: t("payments.actions.cancel"),
                                  hacer: () => anular.mutateAsync(p.id),
                                }),
                            },
                            p.status === "completed" &&
                              (p.category === "membership" || p.category === "topup") &&
                              (user?.level ?? 0) >= 3 && {
                                texto: t("payments.actions.refund"),
                                icono: Undo2,
                                grave: true,
                                hacer: () =>
                                  setPregunta({
                                    titulo: t("payments.refundTitle", { amount: bs(p.amount), name: p.name }),
                                    detalle: t("payments.refundDetail"),
                                    boton: t("payments.actions.refund"),
                                    hacer: () => devolver.mutateAsync(p.id),
                                  }),
                              },
                          ]}
                        />
                      ),
                    },
                  ]}
                />
                <Paginas page={d.page} pages={d.pages} ir={setPage} />
              </>
            )}
          </Estado>
        </CardContent>
      </Card>
      {vendiendo && <VenderPlan cerrar={() => setVendiendo(false)} />}
      {cobrando && <Cobrar pago={cobrando} cerrar={() => setCobrando(null)} />}
      <Confirmar pregunta={pregunta} cerrar={() => setPregunta(null)} />
    </div>
  )
}

function Cobrar({ pago, cerrar }: { pago: Pago; cerrar: () => void }) {
  const { t, bs } = useLanguage()
  const { datos, campo } = useCampos({ method: pago.method })
  const cobrar = useAccion(() => pedir("POST", `/payments/${pago.id}/confirm`, { method: datos.method as Metodo }), t("payments.confirm.done"), true)
  return (
    <Formulario
      abierto
      cerrar={cerrar}
      titulo={t("payments.confirm.title", { amount: bs(pago.amount), name: pago.name })}
      detalle={t("payments.confirm.detail", { concept: pago.concept })}
      boton={t("payments.confirm.button")}
      enviar={() => cobrar.mutateAsync()}
    >
      <CampoOpcion {...campo("method")} etiqueta={t("payments.sale.method")} opciones={METODOS.map((m) => [m, t(`methods.${m}`)])} />
    </Formulario>
  )
}
