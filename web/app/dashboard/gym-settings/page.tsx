"use client"

import { Pencil, Plus, Trash } from "lucide-react"
import { useState } from "react"
import { EstadoTexto } from "@/components/estado-texto"
import { CampoLargo, CampoNumero, CampoSiNo, CampoTexto, Confirmar, Formulario, ProveedorErrores, useCampos, type Pregunta } from "@/components/formulario"
import { Marcas } from "@/components/marcas"
import { Acciones, Encabezado, Estado, Tabla } from "@/components/tabla"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ErrorApi, pedir } from "@/lib/api"
import { useAccion, useDatos } from "@/lib/datos"
import { useLanguage } from "@/lib/idioma"
import type { Gimnasio, Plan, Servicio } from "@/lib/tipos"

export default function GymSettingsPage() {
  const { t } = useLanguage()
  const gym = useDatos<Gimnasio>("/gym")
  return (
    <div className="space-y-4">
      <Encabezado titulo={t("gymSettings.title")} />
      <Tabs defaultValue="profile" className="space-y-4">
        <TabsList>
          <TabsTrigger value="profile">{t("gymSettings.tabs.profile")}</TabsTrigger>
          <TabsTrigger value="memberships">{t("gymSettings.tabs.memberships")}</TabsTrigger>
        </TabsList>
        <TabsContent value="profile">
          <Card>
            <CardHeader>
              <CardTitle>{t("gymSettings.tabs.profile")}</CardTitle>
            </CardHeader>
            <CardContent>
              <Estado consulta={gym} alto={6}>
                {(g) => <Perfil gym={g} />}
              </Estado>
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="memberships">
          <Planes />
        </TabsContent>
      </Tabs>
    </div>
  )
}

const SERVICIOS: Servicio[] = ["weights", "cardio", "groupClasses", "personalTraining"]

function Perfil({ gym: { id: _, ...gym } }: { gym: Gimnasio }) {
  const { t } = useLanguage()
  const { datos, campo } = useCampos({ ...gym, capacity: String(gym.capacity) })
  const guardar = useAccion(() => pedir("PUT", "/gym", { ...datos, capacity: Number(datos.capacity) }), t("gymSettings.saved"))
  return (
    <ProveedorErrores value={guardar.error instanceof ErrorApi ? guardar.error.campos : {}}>
      <form
        className="grid max-w-3xl gap-4 md:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault()
          guardar.mutate()
        }}
      >
        <CampoTexto {...campo("name")} etiqueta={t("auth.register.gymName")} required minLength={3} />
        <CampoTexto {...campo("address")} etiqueta={t("auth.register.gymAddress")} required minLength={5} />
        <CampoTexto {...campo("phone")} etiqueta={t("auth.register.gymPhone")} type="tel" required />
        <CampoTexto {...campo("opening_hours")} etiqueta={t("auth.register.gymHours")} required />
        <CampoNumero {...campo("capacity")} etiqueta={t("auth.register.gymCapacity")} min={1} step={1} />
        <CampoTexto {...campo("social_media")} etiqueta={t("auth.register.gymSocial")} />
        <Marcas titulo={t("auth.register.gymServices")} opciones={SERVICIOS.map((s) => [s, t(`auth.register.services.${s}`)])} valor={datos.services_offered} alCambiar={campo("services_offered").alCambiar} />
        <div>
          <Button type="submit" disabled={guardar.isPending}>
            {guardar.isPending ? t("common.saving") : t("common.save")}
          </Button>
        </div>
      </form>
    </ProveedorErrores>
  )
}

function Planes() {
  const { t, bs } = useLanguage()
  const planes = useDatos<Plan[]>("/plans")
  const [form, setForm] = useState<{ de?: Plan } | null>(null)
  const [pregunta, setPregunta] = useState<Pregunta | null>(null)
  const quitar = useAccion((id: string) => pedir("DELETE", `/plans/delete/${id}`), t("gymSettings.memberships.deleted"))
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <CardTitle>{t("gymSettings.memberships.title")}</CardTitle>
        <Button onClick={() => setForm({})}>
          <Plus className="mr-2 h-4 w-4" aria-hidden />
          {t("gymSettings.memberships.add")}
        </Button>
      </CardHeader>
      <CardContent>
        <Estado consulta={planes} alto={5}>
          {(lista) => (
            <Tabla
              filas={lista}
              vacio={t("gymSettings.memberships.none")}
              columnas={[
                {
                  titulo: t("gymSettings.memberships.table.name"),
                  tipo: "fuerte",
                  ver: (p) => (
                    <>
                      {p.name}
                      <span className="hidden max-w-xs text-xs font-normal md:block text-muted-foreground">{p.description}</span>
                    </>
                  ),
                },
                { titulo: t("gymSettings.memberships.table.price"), ver: (p) => <span className="whitespace-nowrap">{bs(p.price)}</span> },
                { titulo: t("gymSettings.memberships.table.duration"), ver: (p) => (p.duration_months === 1 ? t("payments.sale.month") : t("payments.sale.months", { n: p.duration_months })), extra: true },
                { titulo: t("gymSettings.memberships.table.features"), ver: (p) => p.services_offered.join(", "), extra: true },
                { titulo: t("gymSettings.memberships.table.members"), ver: (p) => t("classes.taken", { taken: p.members, capacity: p.capacity }), extra: true },
                {
                  titulo: t("gymSettings.memberships.table.status"),
                  ver: (p) => <EstadoTexto tono={p.active ? "bien" : "nada"}>{t(p.active ? "gymSettings.memberships.offered" : "gymSettings.memberships.notOffered")}</EstadoTexto>,
                  extra: true,
                },
                {
                  titulo: t("common.actions"),
                  tipo: "final",
                  ver: (p) => (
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
                              titulo: t("gymSettings.memberships.deleteTitle", { name: p.name }),
                              detalle: t("gymSettings.memberships.deleteDetail"),
                              boton: t("common.delete"),
                              hacer: () => quitar.mutateAsync(p.id),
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
      </CardContent>
      {form && <FormPlan plan={form.de} cerrar={() => setForm(null)} />}
      <Confirmar pregunta={pregunta} cerrar={() => setPregunta(null)} />
    </Card>
  )
}

function FormPlan({ plan: p, cerrar }: { plan?: Plan; cerrar: () => void }) {
  const { t } = useLanguage()
  const { datos, campo } = useCampos({
    name: p?.name ?? "",
    description: p?.description ?? "",
    price: String(p?.price ?? ""),
    duration_months: String(p?.duration_months ?? 1),
    capacity: String(p?.capacity ?? 100),
    services_offered: p?.services_offered.join("\n") ?? "",
    active: p?.active ?? true,
  })
  const guardar = useAccion(
    () => {
      const cuerpo = {
        ...datos,
        price: Number(datos.price),
        duration_months: Number(datos.duration_months),
        capacity: Number(datos.capacity),
        services_offered: datos.services_offered
          .split("\n")
          .map((x) => x.trim())
          .filter(Boolean),
      }
      return pedir(p ? "PATCH" : "POST", p ? `/plans/update/${p.id}` : "/plans/create", cuerpo)
    },
    t(p ? "gymSettings.memberships.updated" : "gymSettings.memberships.created"),
    true,
  )
  return (
    <Formulario abierto cerrar={cerrar} titulo={t(p ? "gymSettings.memberships.editMembership" : "gymSettings.memberships.addMembership")} boton={t("gymSettings.memberships.form.save")} enviar={() => guardar.mutateAsync()}>
      <CampoTexto {...campo("name")} etiqueta={t("gymSettings.memberships.form.name")} required minLength={3} />
      <CampoLargo {...campo("description")} etiqueta={t("gymSettings.memberships.form.description")} rows={2} required minLength={10} maxLength={255} />
      <div className="grid gap-4 sm:grid-cols-3">
        <CampoNumero {...campo("price")} etiqueta={t("gymSettings.memberships.form.price")} min={0.01} step={0.01} />
        <CampoNumero {...campo("duration_months")} etiqueta={t("gymSettings.memberships.form.duration")} min={1} max={36} step={1} />
        <CampoNumero {...campo("capacity")} etiqueta={t("gymSettings.memberships.form.capacity")} min={1} step={1} />
      </div>
      <CampoLargo {...campo("services_offered")} etiqueta={t("gymSettings.memberships.form.features")} rows={4} required />
      <CampoSiNo etiqueta={t("gymSettings.memberships.form.offered")} ayuda={t("gymSettings.memberships.form.offeredHelp")} valor={datos.active} alCambiar={campo("active").alCambiar} />
    </Formulario>
  )
}
