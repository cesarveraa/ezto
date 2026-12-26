"use client"

import { useState } from "react"
import { CampoNumero, CampoOpcion, CampoTexto, Formulario, useCampos } from "@/components/formulario"
import { Estado, Tabla } from "@/components/tabla"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { pedir } from "@/lib/api"
import { useAccion, useDatos } from "@/lib/datos"
import { useLanguage } from "@/lib/idioma"
import type { Movimiento, Producto, Proveedor } from "@/lib/tipos"

type Tipo = Movimiento["movement_type"]
const TIPOS: Tipo[] = ["entrada", "salida", "ajuste", "devolucion"]

export function Inventario() {
  const { t, fecha, hora } = useLanguage()
  const movimientos = useDatos<Movimiento[]>("/inventory?limit=100")
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("store.tabs.inventory")}</CardTitle>
      </CardHeader>
      <CardContent>
        <Estado consulta={movimientos} alto={8}>
          {(lista) => (
            <Tabla
              filas={lista}
              vacio={t("store.inventory.none")}
              columnas={[
                {
                  titulo: t("store.inventory.table.date"),
                  ver: (m) => (
                    <>
                      <span className="whitespace-nowrap">{fecha(m.movement_date, { day: "2-digit", month: "short" })}</span>
                      <span className="block text-xs text-muted-foreground">{hora(m.movement_date)}</span>
                    </>
                  ),
                },
                { titulo: t("store.inventory.table.product"), tipo: "fuerte", ver: (m) => m.product },
                { titulo: t("store.inventory.table.type"), ver: (m) => t(`store.inventory.types.${m.movement_type}`), extra: true },
                { titulo: t("store.inventory.table.qty"), ver: (m) => <span className="tabular-nums">{m.quantity > 0 ? `+${m.quantity}` : String(m.quantity).replace("-", "−")}</span> },
                { titulo: t("store.inventory.table.after"), ver: (m) => <span className="tabular-nums">{m.stock_after}</span>, extra: true },
                {
                  titulo: t("store.inventory.table.reason"),
                  extra: true,
                  ver: (m) => (
                    <>
                      {m.reason}
                      {m.supplier && <span className="block text-xs text-muted-foreground">{m.supplier}</span>}
                    </>
                  ),
                },
                { titulo: t("store.inventory.table.responsible"), ver: (m) => m.responsible, extra: true },
              ]}
            />
          )}
        </Estado>
      </CardContent>
    </Card>
  )
}

export function FormMovimiento({ producto, cerrar }: { producto?: Producto; cerrar: () => void }) {
  const { t } = useLanguage()
  const productos = useDatos<Producto[]>("/products")
  const proveedores = useDatos<Proveedor[]>("/suppliers")
  // El motivo sugerido cambia con el tipo mientras no se escriba otro.
  const [motivo, setMotivo] = useState<string | null>(null)
  const { datos, setDatos, campo } = useCampos({ product_id: producto?.id ?? "", movement_type: "entrada" as Tipo, quantity: "", supplier_id: producto?.supplier_id ?? "", unit_cost: "" })
  const entrada = datos.movement_type === "entrada"
  const reason = motivo ?? t(`store.inventory.reasons.${datos.movement_type}`)
  const registrar = useAccion(
    () =>
      pedir<Movimiento>("POST", "/inventory/create", {
        product_id: datos.product_id,
        movement_type: datos.movement_type,
        quantity: Number(datos.quantity),
        reason,
        supplier_id: entrada ? datos.supplier_id || null : null,
        unit_cost: entrada && datos.unit_cost ? Number(datos.unit_cost) : null,
      }),
    (m) => t("store.inventory.done", { n: m.stock_after }),
    true,
  )
  return (
    <Formulario abierto cerrar={cerrar} titulo={t("store.inventory.add")} boton={t("store.inventory.form.save")} enviar={() => registrar.mutateAsync()}>
      <CampoOpcion
        nombre="product_id"
        valor={datos.product_id}
        alCambiar={(id) => setDatos({ ...datos, product_id: id, supplier_id: productos.data?.find((p) => p.id === id)?.supplier_id ?? "" })}
        etiqueta={t("store.inventory.form.product")}
        vacio={t("store.sales.form.chooseProduct")}
        opciones={(productos.data ?? []).map((p) => [p.id, `${p.name} (${p.current_stock})`])}
      />
      <CampoOpcion {...campo("movement_type")} etiqueta={t("store.inventory.form.type")} ayuda={t(`store.inventory.typeHelp.${datos.movement_type}`)} opciones={TIPOS.map((x) => [x, t(`store.inventory.types.${x}`)])} />
      <CampoNumero {...campo("quantity")} etiqueta={t(datos.movement_type === "ajuste" ? "store.inventory.form.counted" : "store.inventory.form.qty")} min={datos.movement_type === "ajuste" ? 0 : 1} step={1} />
      {entrada && (
        <div className="grid gap-4 sm:grid-cols-2">
          <CampoOpcion {...campo("supplier_id")} etiqueta={t("store.inventory.form.supplier")} vacio={t("store.catalog.form.chooseSupplier")} opciones={(proveedores.data ?? []).map((p) => [p.id, p.name])} />
          <CampoNumero {...campo("unit_cost")} etiqueta={t("store.inventory.form.cost")} min={0.01} step={0.01} required={false} />
        </div>
      )}
      <CampoTexto nombre="reason" valor={reason} alCambiar={setMotivo} etiqueta={t("store.inventory.form.reason")} required minLength={3} maxLength={200} />
    </Formulario>
  )
}
