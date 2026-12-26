"use client"

import { Check } from "lucide-react"
import { useState } from "react"
import { EstadoTexto } from "@/components/estado-texto"
import { CampoSiNo, CampoTexto, Formulario, useCampos } from "@/components/formulario"
import { Estado, Paginas, Tabla } from "@/components/tabla"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Total, useCotizacion } from "@/components/vender-plan"
import { pedir } from "@/lib/api"
import { useAccion, useDatos } from "@/lib/datos"
import { useLanguage } from "@/lib/idioma"
import type { MiFicha, Pagina, Pago, Plan } from "@/lib/tipos"

export default function ClientPaymentsPage() {
  const { t, bs, fecha } = useLanguage()
  const ficha = useDatos<MiFicha>("/members/me")
  const planes = useDatos<Plan[]>("/plans")
  const [page, setPage] = useState(1)
  const pagos = useDatos<Pagina<Pago>>(`/payments?page=${page}&size=10`)
  const [elegido, setElegido] = useState<Plan | null>(null)
  const renovar = useAccion(
    ({ id, auto_renew }: { id: string; auto_renew: boolean }) => pedir<{ auto_renew: boolean }>("PATCH", `/memberships/update/${id}`, { auto_renew }),
    (r) => t(r.auto_renew ? "client.renewOn" : "client.renewOff"),
  )
  const anular = useAccion((id: string) => pedir("POST", `/payments/${id}/cancel`), t("payments.cancelled"))
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold tracking-tight">{t("client.payments")}</h1>
      <Estado consulta={ficha} alto={3}>
        {(f) => (
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">{t("client.dashboard.balance")}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold">{bs(f.balance)}</p>
                <p className="text-sm text-muted-foreground">{t("client.dashboard.balanceHelp")}</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">{t("client.dashboard.membershipStatus")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <p className="text-3xl font-bold">{f.active ? f.plan : t("client.dashboard.noMembership")}</p>
                  {f.active && f.end_date && <p className="text-sm text-muted-foreground">{t("client.dashboard.until", { date: fecha(f.end_date) })}</p>}
                  {f.pending_plan && <p className="mt-1 text-sm text-orange-700 dark:text-orange-400">{t("client.dashboard.waiting", { plan: f.pending_plan })}</p>}
                </div>
                {f.membership_id && (
                  <CampoSiNo etiqueta={t("client.renewLabel")} ayuda={t("client.renewHelp")} valor={f.auto_renew} alCambiar={(auto_renew) => renovar.mutate({ id: f.membership_id!, auto_renew })} />
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </Estado>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">{t("client.plansTitle")}</h2>
        <Estado consulta={planes}>
          {(lista) => (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {lista.map((p) => (
                <Card key={p.id} className="flex flex-col">
                  <CardHeader>
                    <CardTitle className="text-lg">{p.name}</CardTitle>
                    <CardDescription>{p.description}</CardDescription>
                  </CardHeader>
                  <CardContent className="flex-1">
                    <p className="mb-3">
                      <span className="text-2xl font-bold">{bs(p.price)}</span>{" "}
                      <span className="text-sm text-muted-foreground">{p.duration_months === 1 ? t("payments.sale.month") : t("payments.sale.months", { n: p.duration_months })}</span>
                    </p>
                    <ul className="space-y-1 text-sm">
                      {p.services_offered.map((x) => (
                        <li key={x} className="flex">
                          <Check className="mr-2 mt-0.5 h-4 w-4 shrink-0 text-green-600 dark:text-green-500" aria-hidden />
                          {x}
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                  <CardFooter>
                    <Button className="w-full" disabled={p.members >= p.capacity || Boolean(ficha.data?.pending_plan)} aria-label={`${t("client.choosePlan")}: ${p.name}`} onClick={() => setElegido(p)}>
                      {t(p.members >= p.capacity ? "classes.full" : "client.choosePlan")}
                    </Button>
                  </CardFooter>
                </Card>
              ))}
            </div>
          )}
        </Estado>
      </section>
      <Card>
        <CardHeader>
          <CardTitle>{t("client.history")}</CardTitle>
        </CardHeader>
        <CardContent>
          <Estado consulta={pagos} alto={5}>
            {(d) => (
              <>
                <Tabla
                  filas={d.items}
                  vacio={t("payments.empty")}
                  columnas={[
                    { titulo: t("payments.table.date"), ver: (p) => <span className="whitespace-nowrap">{fecha(p.timestamp, { day: "2-digit", month: "short" })}</span> },
                    { titulo: t("payments.table.concept"), tipo: "fuerte", ver: (p) => p.concept },
                    { titulo: t("payments.table.method"), ver: (p) => t(`methods.${p.method}`), extra: true },
                    {
                      titulo: t("payments.table.status"),
                      extra: true,
                      ver: (p) => <EstadoTexto tono={({ completed: "bien", pending: "aviso", refunded: "nada", cancelled: "nada" } as const)[p.status]}>{t(`payments.status.${p.status}`)}</EstadoTexto>,
                    },
                    {
                      titulo: t("payments.table.amount"),
                      tipo: "final",
                      ver: (p) => (
                        <>
                          <span className="whitespace-nowrap">{bs(p.amount)}</span>
                          {p.status === "pending" && (
                            <Button variant="link" className="block h-auto w-full p-0 text-right text-xs" disabled={anular.isPending} onClick={() => anular.mutate(p.id)}>
                              {t("client.cancelRequest")}
                            </Button>
                          )}
                        </>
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
      {elegido && ficha.data && <Comprar plan={elegido} saldo={ficha.data.balance} cerrar={() => setElegido(null)} />}
    </div>
  )
}

function Comprar({ plan, saldo, cerrar }: { plan: Plan; saldo: number; cerrar: () => void }) {
  const { t, bs } = useLanguage()
  const { datos, campo } = useCampos({ promo_code: "", auto_renew: false, como: "saldo" as "saldo" | "recepcion" })
  const luego = datos.como === "recepcion"
  const cotizacion = useCotizacion(plan.id, null, datos.promo_code.trim(), true)
  const comprar = useAccion(
    () =>
      pedir("POST", "/memberships/create", {
        plan_id: plan.id,
        promo_code: datos.promo_code.trim(),
        auto_renew: datos.auto_renew,
        pay_later: luego,
        method: luego ? "efectivo" : "saldo",
      }),
    t(luego ? "client.buy.reserved" : "client.buy.done"),
    true,
  )
  return (
    <Formulario abierto cerrar={cerrar} titulo={t("client.buy.title", { name: plan.name })} detalle={plan.description} boton={t("client.buy.button")} enviar={() => comprar.mutateAsync()}>
      <fieldset>
        <legend className="mb-3 text-sm font-medium">{t("client.buy.method")}</legend>
        <RadioGroup value={datos.como} onValueChange={(v) => campo("como").alCambiar(v as "saldo" | "recepcion")}>
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="saldo" id="con-saldo" />
            <Label htmlFor="con-saldo">{t("client.buy.balance", { amount: bs(saldo) })}</Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="recepcion" id="en-recepcion" />
            <Label htmlFor="en-recepcion">{t("client.buy.reception")}</Label>
          </div>
        </RadioGroup>
        {luego && <p className="mt-2 text-xs text-muted-foreground">{t("client.buy.receptionHelp")}</p>}
      </fieldset>
      <CampoTexto {...campo("promo_code")} etiqueta={t("payments.sale.code")} autoComplete="off" className="[&_input]:uppercase" />
      <CampoSiNo etiqueta={t("client.renewLabel")} ayuda={t("client.renewHelp")} valor={datos.auto_renew} alCambiar={campo("auto_renew").alCambiar} />
      <Total cotizacion={cotizacion} />
    </Formulario>
  )
}
