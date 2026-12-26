"use client"

import { Minus, Plus, Undo2 } from "lucide-react"
import { useDeferredValue, useState } from "react"
import { ElegirMiembro } from "@/components/elegir-miembro"
import { EstadoTexto } from "@/components/estado-texto"
import { CampoOpcion, Confirmar, Formulario, type Pregunta } from "@/components/formulario"
import { Acciones, Buscador, Estado, Paginas, Tabla } from "@/components/tabla"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { METODOS } from "@/components/vender-plan"
import { pedir } from "@/lib/api"
import { useAccion, useDatos } from "@/lib/datos"
import { useLanguage } from "@/lib/idioma"
import type { Metodo, Miembro, Pagina, Producto, Venta } from "@/lib/tipos"

export function Ventas() {
  const { t, bs, fecha, hora } = useLanguage()
  const [buscar, setBuscar] = useState("")
  const buscado = useDeferredValue(buscar.trim())
  const [page, setPage] = useState(1)
  const [pregunta, setPregunta] = useState<Pregunta | null>(null)
  const ventas = useDatos<Pagina<Venta>>(`/purchases?page=${page}&search=${encodeURIComponent(buscado)}`)
  const devolver = useAccion((id: string) => pedir("POST", `/purchases/${id}/refund`), t("store.sales.refunded"))
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("store.tabs.sales")}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="mb-4">
          <Buscador
            valor={buscar}
            alCambiar={(v) => {
              setBuscar(v)
              setPage(1)
            }}
            texto={t("store.sales.search")}
          />
        </div>
        <Estado consulta={ventas} alto={10}>
          {(d) => (
            <>
              <Tabla
                filas={d.items}
                vacio={t("store.sales.empty")}
                columnas={[
                  {
                    titulo: t("store.sales.table.date"),
                    ver: (v) => (
                      <>
                        <span className="whitespace-nowrap">{fecha(v.sale_date, { day: "2-digit", month: "short" })}</span>
                        <span className="block text-xs text-muted-foreground">{hora(v.sale_date)}</span>
                      </>
                    ),
                  },
                  { titulo: t("store.sales.table.customer"), tipo: "fuerte", ver: (v) => v.client_name || t("store.sales.counter") },
                  { titulo: t("store.sales.table.items"), ver: (v) => v.items.map((i) => (i.quantity > 1 ? `${i.quantity} × ${i.name}` : i.name)).join(", "), extra: true },
                  { titulo: t("store.sales.table.method"), ver: (v) => t(`methods.${v.payment_method}`), extra: true },
                  { titulo: t("store.sales.table.total"), ver: (v) => <span className="whitespace-nowrap font-medium">{bs(v.total_amount)}</span> },
                  { titulo: t("store.sales.table.seller"), ver: (v) => v.seller, extra: true },
                  {
                    titulo: t("store.sales.table.status"),
                    extra: true,
                    ver: (v) => <EstadoTexto tono={({ completada: "bien", pendiente: "aviso", cancelada: "nada", devuelta: "nada" } as const)[v.status]}>{t(`store.sales.status.${v.status}`)}</EstadoTexto>,
                  },
                  {
                    titulo: t("common.actions"),
                    tipo: "final",
                    ver: (v) => (
                      <Acciones
                        titulo={`${v.client_name || t("store.sales.counter")}, ${bs(v.total_amount)}`}
                        acciones={[
                          v.status === "completada" && {
                            texto: t("store.sales.refund"),
                            icono: Undo2,
                            grave: true,
                            hacer: () =>
                              setPregunta({
                                titulo: t("store.sales.refundTitle", { amount: bs(v.total_amount) }),
                                detalle: t("store.sales.refundDetail"),
                                boton: t("store.sales.refund"),
                                hacer: () => devolver.mutateAsync(v.id),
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
        <Confirmar pregunta={pregunta} cerrar={() => setPregunta(null)} />
      </CardContent>
    </Card>
  )
}

export function NuevaVenta({ cerrar }: { cerrar: () => void }) {
  const { t, bs } = useLanguage()
  const productos = useDatos<Producto[]>("/products")
  const [carrito, setCarrito] = useState<Record<string, number>>({})
  const [miembro, setMiembro] = useState<Miembro | null>(null)
  const [metodo, setMetodo] = useState<Metodo>("efectivo")
  const aLaVenta = (productos.data ?? []).filter((p) => p.status === "activo" && p.current_stock > 0)
  const lineas = aLaVenta.filter((p) => carrito[p.id])
  const total = lineas.reduce((n, p) => n + Math.round(p.sale_price * 100) * carrito[p.id], 0) / 100
  const poner = (p: Producto, n: number) => setCarrito((c) => ({ ...c, [p.id]: Math.max(0, Math.min(p.current_stock, n)) }))
  const vender = useAccion(
    () =>
      pedir<Venta & { balance: number | null }>("POST", "/purchases/create", {
        client_id: miembro?.id ?? null,
        payment_method: metodo,
        items: lineas.map((p) => ({ product_id: p.id, quantity: carrito[p.id] })),
      }),
    (v) => (metodo === "saldo" && v.balance !== null ? t("store.sales.form.doneBalance", { amount: bs(v.balance) }) : t("store.sales.form.done")),
    true,
  )
  return (
    <Formulario abierto cerrar={cerrar} ancho="sm:max-w-[560px]" titulo={t("store.sales.form.title")} boton={t("store.sales.form.button", { amount: bs(total) })} enviar={() => vender.mutateAsync()} listo={lineas.length > 0 && (metodo !== "saldo" || miembro !== null)}>
      <Command className="h-auto rounded-md border" label={t("store.sales.form.product")}>
        <CommandInput placeholder={t("store.sales.form.chooseProduct")} />
        <CommandList className="max-h-44">
          <CommandEmpty>{t("common.noResults")}</CommandEmpty>
          <CommandGroup>
            {aLaVenta.map((p) => (
              <CommandItem key={p.id} value={`${p.name} ${p.sku} ${p.barcode ?? ""}`} onSelect={() => poner(p, (carrito[p.id] ?? 0) + 1)}>
                <span className="truncate">{p.name}</span>
                <span className="ml-auto whitespace-nowrap pl-3 text-xs text-muted-foreground">
                  {t("store.sales.form.left", { n: p.current_stock - (carrito[p.id] ?? 0) })}
                </span>
                <span className="w-20 whitespace-nowrap pl-2 text-right text-xs">{bs(p.sale_price)}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
      {lineas.length ? (
        <ul className="divide-y rounded-md border px-3">
          {lineas.map((p) => (
            <li key={p.id} className="flex items-center gap-2 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate">{p.name}</span>
              <Button type="button" variant="outline" size="icon" className="h-8 w-8" aria-label={t("store.sales.form.less", { name: p.name })} onClick={() => poner(p, carrito[p.id] - 1)}>
                <Minus className="h-3 w-3" />
              </Button>
              <span className="w-6 text-center tabular-nums" aria-live="polite">
                {carrito[p.id]}
              </span>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-8 w-8"
                disabled={carrito[p.id] >= p.current_stock}
                aria-label={t("store.sales.form.more", { name: p.name })}
                onClick={() => poner(p, carrito[p.id] + 1)}
              >
                <Plus className="h-3 w-3" />
              </Button>
              <span className="w-24 text-right tabular-nums">{bs(p.sale_price * carrito[p.id])}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{t("store.sales.form.empty")}</p>
      )}
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <ElegirMiembro valor={miembro} alCambiar={setMiembro} etiqueta={t("store.sales.form.customer")} opcional={t("store.sales.form.noCustomer")} />
        <CampoOpcion
          nombre="payment_method"
          valor={metodo}
          alCambiar={setMetodo}
          etiqueta={t("store.sales.form.method")}
          ayuda={metodo === "saldo" && !miembro ? t("store.sales.form.needsMember") : undefined}
          opciones={METODOS.map((m) => [m, t(`methods.${m}`)])}
        />
      </div>
    </Formulario>
  )
}
