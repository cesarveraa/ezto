"use client"

import { useEffect, useState } from "react"
import { ElegirMiembro } from "@/components/elegir-miembro"
import { CampoOpcion, CampoSiNo, CampoTexto, Formulario, useCampos } from "@/components/formulario"
import { ErrorApi, pedir } from "@/lib/api"
import { useAccion, useDatos, useMensajeError } from "@/lib/datos"
import { useLanguage } from "@/lib/idioma"
import type { Cotizacion, Metodo, Miembro, Plan } from "@/lib/tipos"

/** El precio final lo calcula el servidor, con la promoción que corresponda. */
export function useCotizacion(plan_id: string, member_id: string | null, promo_code: string, mio = false) {
  const [resultado, setResultado] = useState<Cotizacion | ErrorApi | null>(null)
  useEffect(() => {
    setResultado(null)
    if (!plan_id || (!member_id && !mio)) return
    let vigente = true
    const espera = setTimeout(
      () =>
        pedir<Cotizacion>("POST", "/memberships/quote", { plan_id, member_id, promo_code }).then(
          (c) => vigente && setResultado(c),
          (e) => vigente && e instanceof ErrorApi && setResultado(e),
        ),
      promo_code ? 400 : 0,
    )
    return () => {
      vigente = false
      clearTimeout(espera)
    }
  }, [plan_id, member_id, promo_code, mio])
  return resultado
}

export function Total({ cotizacion }: { cotizacion: Cotizacion | ErrorApi | null }) {
  const { t, bs } = useLanguage()
  const mensaje = useMensajeError()
  if (!cotizacion) return null
  if (cotizacion instanceof ErrorApi)
    return (
      <p role="alert" className="text-sm text-red-600 dark:text-red-400">
        {mensaje(cotizacion)}
      </p>
    )
  const { price, list_price, months, promotion } = cotizacion
  return (
    <div className="flex items-end justify-between gap-4 rounded-md bg-muted p-3" aria-live="polite">
      <div className="text-sm">
        <p className="font-medium">{t("payments.sale.total")}</p>
        <p className="text-muted-foreground">{months === 1 ? t("payments.sale.month") : t("payments.sale.months", { n: months })}</p>
        {promotion && <p className="text-orange-600 dark:text-orange-500">{promotion}</p>}
      </div>
      <p className="text-right text-2xl font-bold">
        {price < list_price && <s className="mr-2 text-sm font-normal text-muted-foreground">{bs(list_price)}</s>}
        <span className="whitespace-nowrap">{bs(price)}</span>
      </p>
    </div>
  )
}

export const METODOS: Metodo[] = ["efectivo", "qr", "tarjeta", "transferencia", "saldo"]

export function VenderPlan({ miembro, cerrar }: { miembro?: Miembro; cerrar: () => void }) {
  const { t, bs } = useLanguage()
  const planes = useDatos<Plan[]>("/plans")
  const [quien, setQuien] = useState<Miembro | null>(miembro ?? null)
  const { datos, campo } = useCampos({ plan_id: "", promo_code: "", method: "efectivo" as Metodo, auto_renew: false, pay_later: false })
  const cotizacion = useCotizacion(datos.plan_id, quien?.id ?? null, datos.promo_code.trim())
  const vender = useAccion(
    () => pedir<{ name: string }>("POST", "/memberships/create", { ...datos, promo_code: datos.promo_code.trim(), member_id: quien?.id ?? null }),
    (r) => (datos.pay_later ? t("payments.sale.reserved") : t("payments.sale.done", { name: r.name })),
    true,
  )
  return (
    <Formulario abierto cerrar={cerrar} titulo={t("payments.sale.title")} boton={t("payments.sale.button")} enviar={() => vender.mutateAsync()}>
      <ElegirMiembro valor={quien} alCambiar={setQuien} etiqueta={t("payments.sale.member")} />
      <CampoOpcion
        {...campo("plan_id")}
        etiqueta={t("payments.sale.plan")}
        vacio={t("payments.sale.choosePlan")}
        opciones={(planes.data ?? []).filter((p) => p.active).map((p) => [p.id, t("payments.sale.planOption", { name: p.name, price: bs(p.price) })])}
      />
      <CampoTexto {...campo("promo_code")} etiqueta={t("payments.sale.code")} autoComplete="off" className="[&_input]:uppercase" />
      <CampoSiNo etiqueta={t("payments.sale.later")} ayuda={t("payments.sale.laterHelp")} valor={datos.pay_later} alCambiar={campo("pay_later").alCambiar} />
      {!datos.pay_later && <CampoOpcion {...campo("method")} etiqueta={t("payments.sale.method")} opciones={METODOS.map((m) => [m, t(`methods.${m}`)])} />}
      <CampoSiNo etiqueta={t("payments.sale.renew")} ayuda={t("payments.sale.renewHelp")} valor={datos.auto_renew} alCambiar={campo("auto_renew").alCambiar} />
      <Total cotizacion={cotizacion} />
    </Formulario>
  )
}
