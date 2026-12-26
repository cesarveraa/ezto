"use client"

import { Pencil, Plus, Trash } from "lucide-react"
import { useState } from "react"
import { EstadoTexto } from "@/components/estado-texto"
import { CampoLargo, CampoNumero, CampoOpcion, CampoSiNo, CampoTexto, Confirmar, Formulario, useCampos, type Pregunta } from "@/components/formulario"
import { Acciones, Encabezado, Estado, Filtro, Tabla } from "@/components/tabla"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { pedir } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import { useAccion, useDatos } from "@/lib/datos"
import { hoy, masDias, useLanguage } from "@/lib/idioma"
import type { Plan, Promocion } from "@/lib/tipos"

const momento = (p: Promocion) => (!p.status ? "off" : p.end_date < hoy() ? "ended" : p.start_date > hoy() ? "scheduled" : "active")

export default function PromotionsPage() {
  const { t, fecha } = useLanguage()
  const { user } = useAuth()
  const promociones = useDatos<Promocion[]>("/promotions")
  const planes = useDatos<Plan[]>("/plans")
  const [filtro, setFiltro] = useState<"all" | "active" | "others">("all")
  const [form, setForm] = useState<{ de?: Promocion } | null>(null)
  const [pregunta, setPregunta] = useState<Pregunta | null>(null)
  const quitar = useAccion((id: string) => pedir("DELETE", `/promotions/delete/${id}`), t("promotions.deleted"))
  const manda = (user?.level ?? 0) >= 3
  const valor = (p: Promocion) => t(p.discount_type === "free_month" && p.discount_value > 1 ? "promotions.value.free_months" : `promotions.value.${p.discount_type}`, { n: p.discount_value })
  return (
    <div className="space-y-4">
      <Encabezado titulo={t("promotions.title")}>
        <Filtro nombre={t("promotions.table.status")} valor={filtro} alCambiar={setFiltro} opciones={(["all", "active", "others"] as const).map((f) => [f, t(`promotions.filter.${f}`)])} />
        {manda && (
          <Button onClick={() => setForm({})}>
            <Plus className="mr-2 h-4 w-4" aria-hidden />
            {t("promotions.add")}
          </Button>
        )}
      </Encabezado>
      <Card>
        <CardHeader>
          <CardTitle>{t("promotions.title")}</CardTitle>
          <CardDescription>{t("promotions.description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <Estado consulta={promociones}>
            {(todas) => (
              <Tabla
                filas={todas.filter((p) => filtro === "all" || (momento(p) === "active") === (filtro === "active"))}
                vacio={t(todas.length ? "common.noResults" : "promotions.none")}
                columnas={[
                  {
                    titulo: t("promotions.table.name"),
                    tipo: "fuerte",
                    ver: (p) => (
                      <>
                        {p.name}
                        <span className="hidden max-w-sm text-xs font-normal md:block text-muted-foreground">{p.description}</span>
                      </>
                    ),
                  },
                  { titulo: t("promotions.table.discount"), ver: (p) => <span className="whitespace-nowrap">{valor(p)}</span> },
                  {
                    titulo: t("promotions.table.dates"),
                    extra: true,
                    ver: (p) => (
                      <span className="whitespace-nowrap">
                        {fecha(p.start_date)} – {fecha(p.end_date)}
                      </span>
                    ),
                  },
                  {
                    titulo: t("promotions.table.applicableTo"),
                    extra: true,
                    ver: (p) =>
                      p.applicable_to === "specific_plan" ? t("promotions.onlyPlan", { name: planes.data?.find((x) => x.id === p.plan_id)?.name ?? "" }) : t(`promotions.to.${p.applicable_to}`),
                  },
                  {
                    titulo: t("promotions.table.code"),
                    extra: true,
                    ver: (p) => (
                      <>
                        {p.auto_apply && <span className="block">{t("promotions.auto")}</span>}
                        {p.promo_code && <span className="font-medium">{p.promo_code}</span>}
                      </>
                    ),
                  },
                  {
                    titulo: t("promotions.table.status"),
                    ver: (p) => <EstadoTexto tono={({ active: "bien", scheduled: "aviso", ended: "nada", off: "nada" } as const)[momento(p)]}>{t(`promotions.status.${momento(p)}`)}</EstadoTexto>,
                  },
                  ...(manda
                    ? [
                        {
                          titulo: t("common.actions"),
                          tipo: "final" as const,
                          ver: (p: Promocion) => (
                            <Acciones
                              titulo={p.name}
                              acciones={[
                                { texto: t("common.edit"), icono: Pencil, hacer: () => setForm({ de: p }) },
                                {
                                  texto: t("common.delete"),
                                  icono: Trash,
                                  grave: true,
                                  hacer: () =>
                                    setPregunta({
                                      titulo: t("promotions.deleteTitle", { name: p.name }),
                                      detalle: t("promotions.deleteDetail"),
                                      boton: t("common.delete"),
                                      hacer: () => quitar.mutateAsync(p.id),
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
        </CardContent>
      </Card>
      {form && <FormPromocion promocion={form.de} planes={planes.data ?? []} cerrar={() => setForm(null)} />}
      <Confirmar pregunta={pregunta} cerrar={() => setPregunta(null)} />
    </div>
  )
}

function FormPromocion({ promocion: p, planes, cerrar }: { promocion?: Promocion; planes: Plan[]; cerrar: () => void }) {
  const { t } = useLanguage()
  const { datos, campo } = useCampos({
    name: p?.name ?? "",
    description: p?.description ?? "",
    start_date: p?.start_date ?? hoy(),
    end_date: p?.end_date ?? masDias(hoy(), 30),
    discount_type: p?.discount_type ?? ("percentage" as Promocion["discount_type"]),
    discount_value: String(p?.discount_value ?? 10),
    applicable_to: p?.applicable_to ?? ("all_users" as Promocion["applicable_to"]),
    plan_id: p?.plan_id ?? "",
    auto_apply: p?.auto_apply ?? true,
    promo_code: p?.promo_code ?? "",
    status: p?.status ?? true,
  })
  const guardar = useAccion(
    () => {
      const cuerpo = {
        ...datos,
        discount_value: Number(datos.discount_value),
        plan_id: datos.applicable_to === "specific_plan" ? datos.plan_id || null : null,
        promo_code: datos.promo_code.trim() || null,
      }
      return pedir(p ? "PATCH" : "POST", p ? `/promotions/update/${p.id}` : "/promotions/create", cuerpo)
    },
    t(p ? "promotions.updated" : "promotions.created"),
    true,
  )
  return (
    <Formulario abierto cerrar={cerrar} ancho="sm:max-w-[560px]" titulo={t(p ? "promotions.editPromotion" : "promotions.addPromotion")} boton={t("promotions.form.save")} enviar={() => guardar.mutateAsync()}>
      <CampoTexto {...campo("name")} etiqueta={t("promotions.form.name")} required minLength={3} maxLength={50} />
      <CampoLargo {...campo("description")} etiqueta={t("promotions.form.description")} rows={2} required minLength={10} maxLength={255} />
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoTexto {...campo("start_date")} etiqueta={t("promotions.form.startDate")} type="date" required />
        <CampoTexto {...campo("end_date")} etiqueta={t("promotions.form.endDate")} type="date" required />
        <CampoOpcion {...campo("discount_type")} etiqueta={t("promotions.form.type")} opciones={(["percentage", "fixed", "free_month"] as const).map((x) => [x, t(`promotions.types.${x}`)])} />
        <CampoNumero {...campo("discount_value")} etiqueta={t("promotions.form.value")} min={1} step={1} />
        <CampoOpcion
          {...campo("applicable_to")}
          etiqueta={t("promotions.form.to")}
          opciones={(["all_users", "new_users", "loyal_users", "specific_plan"] as const).map((x) => [x, t(`promotions.to.${x}`)])}
        />
        {datos.applicable_to === "specific_plan" && (
          <CampoOpcion {...campo("plan_id")} etiqueta={t("promotions.form.plan")} vacio={t("payments.sale.choosePlan")} opciones={planes.map((x) => [x.id, x.name])} />
        )}
      </div>
      <CampoSiNo etiqueta={t("promotions.form.auto")} ayuda={t("promotions.form.autoHelp")} valor={datos.auto_apply} alCambiar={campo("auto_apply").alCambiar} />
      <CampoTexto {...campo("promo_code")} etiqueta={t(datos.auto_apply ? "promotions.form.codeOptional" : "promotions.form.code")} ayuda={t("promotions.form.codeHelp")} required={!datos.auto_apply} className="[&_input]:uppercase" />
      <CampoSiNo etiqueta={t("promotions.form.active")} valor={datos.status} alCambiar={campo("status").alCambiar} />
    </Formulario>
  )
}
