"use client"

import { Pencil, Trash } from "lucide-react"
import { useState } from "react"
import { EstadoTexto } from "@/components/estado-texto"
import { CampoOpcion, CampoTexto, Confirmar, Formulario, useCampos, type Pregunta } from "@/components/formulario"
import { Acciones, Estado, Tabla } from "@/components/tabla"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { pedir } from "@/lib/api"
import { useAccion, useDatos } from "@/lib/datos"
import { useLanguage } from "@/lib/idioma"
import type { Proveedor } from "@/lib/tipos"

export function Proveedores({ nivel }: { nivel: number }) {
  const { t } = useLanguage()
  const proveedores = useDatos<Proveedor[]>("/suppliers")
  const [editando, setEditando] = useState<Proveedor | null>(null)
  const [pregunta, setPregunta] = useState<Pregunta | null>(null)
  const quitar = useAccion((id: string) => pedir("DELETE", `/suppliers/delete/${id}`), t("store.suppliers.deleted"))
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("store.tabs.suppliers")}</CardTitle>
      </CardHeader>
      <CardContent>
        <Estado consulta={proveedores} alto={4}>
          {(lista) => (
            <Tabla
              filas={lista}
              vacio={t("store.suppliers.none")}
              columnas={[
                {
                  titulo: t("store.suppliers.table.name"),
                  tipo: "fuerte",
                  ver: (p) => (
                    <>
                      {p.name}
                      <span className="block text-xs font-normal text-muted-foreground">{p.address}</span>
                    </>
                  ),
                },
                {
                  titulo: t("store.suppliers.table.contact"),
                  ver: (p) => (
                    <>
                      <a className="hover:underline" href={`tel:${p.phone.replace(/\s/g, "")}`}>
                        {p.phone}
                      </a>
                      <a className="block break-all text-xs text-muted-foreground hover:underline" href={`mailto:${p.contact_email}`}>
                        {p.contact_email}
                      </a>
                    </>
                  ),
                },
                { titulo: t("store.suppliers.table.terms"), ver: (p) => p.payment_terms, extra: true },
                { titulo: t("store.suppliers.table.products"), ver: (p) => p.products.join(", "), extra: true },
                {
                  titulo: t("store.suppliers.table.status"),
                  extra: true,
                  ver: (p) => <EstadoTexto tono={({ activo: "bien", inactivo: "nada", suspendido: "mal" } as const)[p.status]}>{t(`members.status.${p.status}`)}</EstadoTexto>,
                },
                ...(nivel >= 3
                  ? [
                      {
                        titulo: t("common.actions"),
                        tipo: "final" as const,
                        ver: (p: Proveedor) => (
                          <Acciones
                            titulo={p.name}
                            acciones={[
                              { texto: t("common.edit"), icono: Pencil, hacer: () => setEditando(p) },
                              {
                                texto: t("common.delete"),
                                icono: Trash,
                                grave: true,
                                hacer: () =>
                                  setPregunta({
                                    titulo: t("store.suppliers.deleteTitle", { name: p.name }),
                                    detalle: t("store.suppliers.deleteDetail"),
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
      {editando && <FormProveedor proveedor={editando} cerrar={() => setEditando(null)} />}
      <Confirmar pregunta={pregunta} cerrar={() => setPregunta(null)} />
    </Card>
  )
}

export function FormProveedor({ proveedor: p, cerrar }: { proveedor?: Proveedor; cerrar: () => void }) {
  const { t } = useLanguage()
  const { datos, campo } = useCampos({
    name: p?.name ?? "",
    contact_email: p?.contact_email ?? "",
    phone: p?.phone ?? "",
    address: p?.address ?? "",
    payment_terms: p?.payment_terms ?? "",
    status: p?.status ?? ("activo" as Proveedor["status"]),
  })
  const guardar = useAccion(
    () => pedir(p ? "PATCH" : "POST", p ? `/suppliers/update/${p.id}` : "/suppliers/create", datos),
    t(p ? "store.suppliers.updated" : "store.suppliers.created"),
    true,
  )
  return (
    <Formulario abierto cerrar={cerrar} titulo={t(p ? "store.suppliers.editTitle" : "store.suppliers.addTitle")} boton={t("store.suppliers.form.save")} enviar={() => guardar.mutateAsync()}>
      <CampoTexto {...campo("name")} etiqueta={t("store.suppliers.form.name")} required minLength={3} />
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoTexto {...campo("contact_email")} etiqueta={t("store.suppliers.form.email")} type="email" required />
        <CampoTexto {...campo("phone")} etiqueta={t("store.suppliers.form.phone")} type="tel" required />
      </div>
      <CampoTexto {...campo("address")} etiqueta={t("store.suppliers.form.address")} required minLength={3} />
      <CampoTexto {...campo("payment_terms")} etiqueta={t("store.suppliers.form.terms")} maxLength={100} />
      <CampoOpcion {...campo("status")} etiqueta={t("store.suppliers.form.status")} opciones={(["activo", "inactivo", "suspendido"] as const).map((e) => [e, t(`members.status.${e}`)])} />
    </Formulario>
  )
}
