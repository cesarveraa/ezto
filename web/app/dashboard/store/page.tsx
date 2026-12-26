"use client"

import { Plus, ShoppingCart } from "lucide-react"
import { useState } from "react"
import { Encabezado } from "@/components/tabla"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useAuth } from "@/lib/auth-context"
import { useDatos } from "@/lib/datos"
import { useLanguage } from "@/lib/idioma"
import { FormMovimiento, Inventario } from "./inventario"
import { FormProducto, Productos } from "./productos"
import { FormProveedor, Proveedores } from "./proveedores"
import { NuevaVenta, Ventas } from "./ventas"

type Resumen = { low_stock: { id: string; name: string; current_stock: number }[]; stock_value: number }

export default function StorePage() {
  const { t, bs } = useLanguage()
  const { user } = useAuth()
  const nivel = user?.level ?? 0
  const [tab, setTab] = useState<"catalog" | "sales" | "inventory" | "suppliers">("catalog")
  const [abierto, setAbierto] = useState<"venta" | "producto" | "movimiento" | "proveedor" | null>(null)
  const resumen = useDatos<Resumen>("/store/summary")
  const cerrar = () => setAbierto(null)
  const agregar = {
    catalog: nivel >= 3 && (["producto", t("store.catalog.addProduct")] as const),
    sales: false as const,
    inventory: ["movimiento", t("store.inventory.add")] as const,
    suppliers: nivel >= 3 && (["proveedor", t("store.suppliers.add")] as const),
  }[tab]
  return (
    <div className="space-y-4">
      <Encabezado titulo={t("store.title")}>
        {agregar && (
          <Button variant="outline" onClick={() => setAbierto(agregar[0])}>
            <Plus className="mr-2 h-4 w-4" aria-hidden />
            {agregar[1]}
          </Button>
        )}
        <Button onClick={() => setAbierto("venta")}>
          <ShoppingCart className="mr-2 h-4 w-4" aria-hidden />
          {t("store.sell")}
        </Button>
      </Encabezado>
      {resumen.data && (
        <div className="space-y-1 text-sm">
          {resumen.data.low_stock.length > 0 && (
            <p>
              <span className="text-orange-700 dark:text-orange-400">{t("store.lowStock", { names: resumen.data.low_stock.map((p) => `${p.name} (${p.current_stock})`).join(", ") })}</span>
            </p>
          )}
          <p className="text-muted-foreground">{t("store.stockValue", { amount: bs(resumen.data.stock_value) })}</p>
        </div>
      )}
      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)} className="space-y-4">
        <div className="overflow-x-auto">
          <TabsList>
            {(["catalog", "sales", "inventory", "suppliers"] as const).map((x) => (
              <TabsTrigger key={x} value={x}>
                {t(`store.tabs.${x}`)}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <TabsContent value="catalog">
          <Productos nivel={nivel} />
        </TabsContent>
        <TabsContent value="sales">
          <Ventas />
        </TabsContent>
        <TabsContent value="inventory">
          <Inventario />
        </TabsContent>
        <TabsContent value="suppliers">
          <Proveedores nivel={nivel} />
        </TabsContent>
      </Tabs>
      {abierto === "venta" && <NuevaVenta cerrar={cerrar} />}
      {abierto === "producto" && <FormProducto cerrar={cerrar} />}
      {abierto === "movimiento" && <FormMovimiento cerrar={cerrar} />}
      {abierto === "proveedor" && <FormProveedor cerrar={cerrar} />}
    </div>
  )
}
