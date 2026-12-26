"use client"

import { Pencil, Plus, Trash } from "lucide-react"
import { useState } from "react"
import { CampoOpcion, CampoSiNo, CampoTexto, Confirmar, Formulario, useCampos, type Pregunta } from "@/components/formulario"
import { Acciones, Buscador, Encabezado, Estado, Tabla } from "@/components/tabla"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { pedir } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import { useAccion, useDatos } from "@/lib/datos"
import { useLanguage } from "@/lib/idioma"
import type { Persona } from "@/lib/tipos"
import { llano } from "@/lib/utils"

const ROLES = ["trainer", "receptionist", "manager", "maintenance"] as const
const NIVELES = ["limited", "standard", "full"] as const

export default function StaffPage() {
  const { t } = useLanguage()
  const personal = useDatos<Persona[]>("/personal")
  const [buscar, setBuscar] = useState("")
  const [form, setForm] = useState<{ de?: Persona } | null>(null)
  const [pregunta, setPregunta] = useState<Pregunta | null>(null)
  const quitar = useAccion((id: string) => pedir("DELETE", `/personal/delete/${id}`), t("staff.deleted"))
  return (
    <div className="space-y-4">
      <Encabezado titulo={t("staff.title")}>
        <Button onClick={() => setForm({})}>
          <Plus className="mr-2 h-4 w-4" aria-hidden />
          {t("staff.add")}
        </Button>
      </Encabezado>
      <Card>
        <CardHeader>
          <CardTitle>{t("staff.title")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="mb-4">
            <Buscador valor={buscar} alCambiar={setBuscar} texto={t("staff.search")} />
          </div>
          <Estado consulta={personal} alto={5}>
            {(lista) => (
              <Tabla
                filas={lista.filter((p) => llano(p.name).includes(llano(buscar.trim())))}
                vacio={t(lista.length ? "common.noResults" : "staff.none")}
                columnas={[
                  { titulo: t("staff.table.name"), tipo: "fuerte", ver: (p) => p.name },
                  { titulo: t("staff.table.role"), ver: (p) => t(`staff.roles.${p.role}`) },
                  { titulo: t("staff.table.schedule"), ver: (p) => p.schedule, extra: true },
                  { titulo: t("staff.table.accessLevel"), ver: (p) => t(`staff.accessLevels.${p.access_level}`), extra: true },
                  { titulo: t("staff.table.account"), ver: (p) => p.email ?? <span className="text-muted-foreground">{t("staff.noAccount")}</span>, extra: true },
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
                                titulo: t("staff.deleteTitle", { name: p.name }),
                                detalle: t("staff.deleteDetail"),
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
      </Card>
      {form && <FormPersona persona={form.de} cerrar={() => setForm(null)} />}
      <Confirmar pregunta={pregunta} cerrar={() => setPregunta(null)} />
    </div>
  )
}

function FormPersona({ persona: p, cerrar }: { persona?: Persona; cerrar: () => void }) {
  const { t } = useLanguage()
  const { user } = useAuth()
  const { datos, campo } = useCampos({
    name: p?.name ?? "",
    role: p?.role ?? ("trainer" as Persona["role"]),
    schedule: p?.schedule ?? "",
    access_level: p?.access_level ?? ("limited" as Persona["access_level"]),
    cuenta: Boolean(p?.email),
    email: p?.email ?? "",
    password: "",
  })
  const guardar = useAccion(
    () => {
      const { cuenta, email, password, ...resto } = datos
      const cuerpo = { ...resto, email: cuenta ? email : null, password: cuenta && password ? password : null }
      return pedir(p ? "PATCH" : "POST", p ? `/personal/update/${p.id}` : "/personal/create", cuerpo)
    },
    t(p ? "staff.updated" : "staff.created"),
    true,
  )
  // Solo el dueño da acceso completo.
  const niveles = NIVELES.filter((n) => n !== "full" || user?.role === "gym_owner" || p?.access_level === "full")
  return (
    <Formulario abierto cerrar={cerrar} titulo={t(p ? "staff.editStaff" : "staff.addStaff")} boton={t("staff.form.save")} enviar={() => guardar.mutateAsync()}>
      <CampoTexto {...campo("name")} etiqueta={t("staff.form.name")} required minLength={3} autoComplete="off" />
      <CampoOpcion {...campo("role")} etiqueta={t("staff.form.role")} opciones={ROLES.map((r) => [r, t(`staff.roles.${r}`)])} />
      <CampoTexto {...campo("schedule")} etiqueta={t("staff.form.schedule")} placeholder={t("staff.form.scheduleExample")} required minLength={5} />
      <CampoOpcion
        {...campo("access_level")}
        etiqueta={t("staff.form.accessLevel")}
        ayuda={t(`staff.levelHelp.${datos.access_level}`)}
        opciones={niveles.map((n) => [n, t(`staff.accessLevels.${n}`)])}
      />
      <CampoSiNo etiqueta={t("staff.form.hasAccount")} ayuda={t("staff.form.hasAccountHelp")} valor={datos.cuenta} alCambiar={campo("cuenta").alCambiar} />
      {datos.cuenta && (
        <>
          <CampoTexto {...campo("email")} etiqueta={t("staff.form.email")} type="email" required autoComplete="off" />
          <CampoTexto {...campo("password")} etiqueta={t(p?.email ? "staff.form.newPassword" : "staff.form.password")} type="password" autoComplete="new-password" minLength={8} required={!p?.email} />
        </>
      )}
    </Formulario>
  )
}
