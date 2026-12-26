"use client"

import { Boxes, ImageIcon, Package, Pencil, Trash, X } from "lucide-react"
import { useState } from "react"
import { EstadoTexto } from "@/components/estado-texto"
import { Campo, CampoLargo, CampoNumero, CampoOpcion, CampoSiNo, CampoTexto, Confirmar, Formulario, useCampos, type Pregunta } from "@/components/formulario"
import { Acciones, Buscador, Estado, Filtro, Tabla } from "@/components/tabla"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { pedir } from "@/lib/api"
import { useAccion, useDatos } from "@/lib/datos"
import { useLanguage } from "@/lib/idioma"
import type { Categoria, Producto, Proveedor } from "@/lib/tipos"
import { llano } from "@/lib/utils"
import { FormMovimiento } from "./inventario"

const CATEGORIAS: Categoria[] = ["suplementos", "bebidas", "ropa", "accesorios", "equipo", "otros"]

export function Productos({ nivel }: { nivel: number }) {
  const { t, bs } = useLanguage()
  const productos = useDatos<Producto[]>("/products")
  const [buscar, setBuscar] = useState("")
  const [categoria, setCategoria] = useState<Categoria | "all">("all")
  const [editando, setEditando] = useState<Producto | null>(null)
  const [moviendo, setMoviendo] = useState<Producto | null>(null)
  const [pregunta, setPregunta] = useState<Pregunta | null>(null)
  const quitar = useAccion((id: string) => pedir("DELETE", `/products/delete/${id}`), t("store.catalog.deleted"))
  const pasa = (p: Producto) => (categoria === "all" || p.category === categoria) && llano(`${p.name} ${p.sku} ${p.barcode ?? ""}`).includes(llano(buscar.trim()))
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("store.tabs.catalog")}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <Buscador valor={buscar} alCambiar={setBuscar} texto={t("store.catalog.search")} />
          <Filtro nombre={t("store.catalog.table.category")} valor={categoria} alCambiar={setCategoria} opciones={[["all", t("common.all")], ...CATEGORIAS.map((c): [Categoria, string] => [c, t(`store.catalog.categories.${c}`)])]} />
        </div>
        <Estado consulta={productos} alto={8}>
          {(todos) => (
            <Tabla
              filas={todos.filter(pasa)}
              vacio={t(todos.length ? "common.noResults" : "store.catalog.none")}
              columnas={[
                {
                  titulo: t("store.catalog.table.name"),
                  tipo: "fuerte",
                  ver: (p) => (
                    <div className="flex items-center gap-3">
                      <span className="hidden h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted sm:flex">
                        {p.image ? <img src={p.image} alt="" className="h-full w-full object-cover" /> : <Package className="h-5 w-5 text-muted-foreground" aria-hidden />}
                      </span>
                      <span>
                        {p.name}
                        <span className="block text-xs font-normal text-muted-foreground">{p.sku}</span>
                      </span>
                    </div>
                  ),
                },
                { titulo: t("store.catalog.table.category"), ver: (p) => t(`store.catalog.categories.${p.category}`), extra: true },
                { titulo: t("store.catalog.table.price"), ver: (p) => <span className="whitespace-nowrap">{bs(p.sale_price)}</span> },
                { titulo: t("store.catalog.table.margin"), ver: (p) => `${Math.round(p.profit_margin)} %`, extra: true },
                {
                  titulo: t("store.catalog.table.stock"),
                  ver: (p) => (
                    <span className="flex flex-col items-start gap-1 md:flex-row md:items-center md:gap-2">
                      {p.current_stock}
                      {p.status === "descontinuado" ? (
                        <EstadoTexto tono="nada">{t("store.catalog.discontinued")}</EstadoTexto>
                      ) : p.current_stock === 0 ? (
                        <EstadoTexto tono="mal">{t("store.catalog.soldOut")}</EstadoTexto>
                      ) : (
                        p.low_stock && <EstadoTexto tono="aviso">{t("store.catalog.low")}</EstadoTexto>
                      )}
                    </span>
                  ),
                },
                {
                  titulo: t("common.actions"),
                  tipo: "final",
                  ver: (p) => (
                    <Acciones
                      titulo={p.name}
                      acciones={[
                        { texto: t("store.catalog.updateStock"), icono: Boxes, hacer: () => setMoviendo(p) },
                        nivel >= 3 && { texto: t("common.edit"), icono: Pencil, hacer: () => setEditando(p) },
                        nivel >= 3 && {
                          texto: t("common.delete"),
                          icono: Trash,
                          grave: true,
                          hacer: () =>
                            setPregunta({
                              titulo: t("store.catalog.deleteTitle", { name: p.name }),
                              detalle: t("store.catalog.deleteDetail"),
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
      {editando && <FormProducto producto={editando} cerrar={() => setEditando(null)} />}
      {moviendo && <FormMovimiento producto={moviendo} cerrar={() => setMoviendo(null)} />}
      <Confirmar pregunta={pregunta} cerrar={() => setPregunta(null)} />
    </Card>
  )
}

/** Recorta la foto a un cuadrado de 400 px: pesa poco y se ve igual en todas las pantallas. */
async function achicar(archivo: File): Promise<string> {
  const foto = await createImageBitmap(archivo)
  const lado = Math.min(foto.width, foto.height)
  const lienzo = document.createElement("canvas")
  lienzo.width = lienzo.height = Math.min(400, lado)
  const dibujo = lienzo.getContext("2d")!
  dibujo.fillStyle = "#fff"
  dibujo.fillRect(0, 0, lienzo.width, lienzo.height)
  dibujo.drawImage(foto, (foto.width - lado) / 2, (foto.height - lado) / 2, lado, lado, 0, 0, lienzo.width, lienzo.height)
  return lienzo.toDataURL("image/jpeg", 0.82)
}

export function FormProducto({ producto: p, cerrar }: { producto?: Producto; cerrar: () => void }) {
  const { t } = useLanguage()
  const proveedores = useDatos<Proveedor[]>("/suppliers")
  const [fotoMala, setFotoMala] = useState(false)
  const { datos, setDatos, campo } = useCampos({
    name: p?.name ?? "",
    sku: p?.sku ?? "",
    category: p?.category ?? ("suplementos" as Categoria),
    supplier_id: p?.supplier_id ?? "",
    purchase_price: String(p?.purchase_price ?? ""),
    sale_price: String(p?.sale_price ?? ""),
    current_stock: "0",
    min_stock: String(p?.min_stock ?? 5),
    expiration_date: p?.expiration_date ?? "",
    barcode: p?.barcode ?? "",
    description: p?.description ?? "",
    status: p?.status ?? ("activo" as Producto["status"]),
    image: p?.image ?? null,
  })
  const guardar = useAccion(
    () => {
      const { current_stock, ...resto } = datos
      const cuerpo = {
        ...resto,
        ...(p ? {} : { current_stock: Number(current_stock) }),
        purchase_price: Number(datos.purchase_price),
        sale_price: Number(datos.sale_price),
        min_stock: Number(datos.min_stock),
        expiration_date: datos.expiration_date || null,
        barcode: datos.barcode.trim() || null,
      }
      return pedir(p ? "PATCH" : "POST", p ? `/products/update/${p.id}` : "/products/create", cuerpo)
    },
    t(p ? "store.catalog.updated" : "store.catalog.created"),
    true,
  )
  return (
    <Formulario abierto cerrar={cerrar} ancho="sm:max-w-[620px]" titulo={t(p ? "store.catalog.editProductTitle" : "store.catalog.addProductTitle")} boton={t("store.catalog.form.save")} enviar={() => guardar.mutateAsync()}>
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoTexto {...campo("name")} etiqueta={t("store.catalog.form.name")} required minLength={3} />
        <CampoTexto {...campo("sku")} etiqueta={t("store.catalog.form.sku")} required minLength={4} maxLength={15} className="[&_input]:uppercase" />
        <CampoOpcion {...campo("category")} etiqueta={t("store.catalog.form.category")} opciones={CATEGORIAS.map((c) => [c, t(`store.catalog.categories.${c}`)])} />
        <CampoOpcion
          {...campo("supplier_id")}
          etiqueta={t("store.catalog.form.supplier")}
          vacio={t("store.catalog.form.chooseSupplier")}
          opciones={(proveedores.data ?? []).filter((x) => x.status === "activo" || x.id === p?.supplier_id).map((x) => [x.id, x.name])}
        />
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <CampoNumero {...campo("purchase_price")} etiqueta={t("store.catalog.form.purchasePrice")} min={0.01} step={0.01} />
        <CampoNumero {...campo("sale_price")} etiqueta={t("store.catalog.form.salePrice")} min={0.01} step={0.01} />
        {!p && <CampoNumero {...campo("current_stock")} etiqueta={t("store.catalog.form.stock")} step={1} />}
        <CampoNumero {...campo("min_stock")} etiqueta={t("store.catalog.form.minStock")} step={1} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoTexto {...campo("barcode")} etiqueta={t("store.catalog.form.barcode")} inputMode="numeric" pattern="\d{12,13}" />
        <CampoTexto {...campo("expiration_date")} etiqueta={t("store.catalog.form.expiration")} type="date" />
      </div>
      <CampoLargo {...campo("description")} etiqueta={t("store.catalog.form.description")} rows={2} maxLength={500} />
      <Campo nombre="image" etiqueta={t("store.catalog.form.image")} ayuda={fotoMala ? t("store.catalog.form.imageBad") : undefined}>
        {(props) => (
          <div className="flex items-center gap-3">
            <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
              {datos.image ? <img src={datos.image} alt="" className="h-full w-full object-cover" /> : <ImageIcon className="h-6 w-6 text-muted-foreground" aria-hidden />}
            </span>
            <input
              {...props}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="min-w-0 text-sm file:mr-3 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:py-2 file:text-sm file:font-medium"
              onChange={async (e) => {
                const archivo = e.target.files?.[0]
                if (!archivo) return
                try {
                  const image = await achicar(archivo)
                  setDatos((d) => ({ ...d, image }))
                  setFotoMala(false)
                } catch {
                  setFotoMala(true)
                }
              }}
            />
            {datos.image && (
              <Button type="button" variant="ghost" size="icon" aria-label={t("common.remove")} onClick={() => setDatos({ ...datos, image: null })}>
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
        )}
      </Campo>
      {p && <CampoSiNo etiqueta={t("store.catalog.form.selling")} valor={datos.status === "activo"} alCambiar={(si) => setDatos({ ...datos, status: si ? "activo" : "descontinuado" })} />}
    </Formulario>
  )
}
