"use client"

import type { UseQueryResult } from "@tanstack/react-query"
import { MoreHorizontal, Search, type LucideIcon } from "lucide-react"
import { Fragment } from "react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useMensajeError } from "@/lib/datos"
import { useLanguage } from "@/lib/idioma"
import { cn } from "@/lib/utils"

export type Columna<T> = {
  titulo: string
  ver: (fila: T) => React.ReactNode
  /** `fuerte` para lo que nombra la fila, `final` para números y acciones a la derecha. */
  tipo?: "fuerte" | "final"
  /** Se oculta en pantallas angostas. */
  extra?: boolean
}

/** Muestra lo que haya: cargando, el error con un botón para reintentar, el aviso de vacío o el contenido. */
export function Estado<T>({
  consulta,
  vacio,
  children,
  alto = 3,
}: {
  consulta: UseQueryResult<T>
  vacio?: (datos: T) => React.ReactNode
  children: (datos: T) => React.ReactNode
  alto?: number
}) {
  const { t } = useLanguage()
  const mensaje = useMensajeError()
  if (consulta.data !== undefined) return <>{vacio?.(consulta.data) || children(consulta.data)}</>
  if (consulta.isError)
    return (
      <div className="flex flex-col items-center gap-3 py-10 text-center text-sm" role="alert">
        <p>{mensaje(consulta.error)}</p>
        <Button variant="outline" size="sm" onClick={() => consulta.refetch()}>
          {t("common.retry")}
        </Button>
      </div>
    )
  return (
    <div className="space-y-3 py-2" aria-busy aria-label={t("common.loading")}>
      {Array.from({ length: alto }, (_, i) => (
        <Skeleton key={i} className="h-9 w-full" />
      ))}
    </div>
  )
}

export function Vacio({ children }: { children: React.ReactNode }) {
  return <p className="mx-auto max-w-md py-10 text-center text-sm text-muted-foreground">{children}</p>
}

export function Tabla<T extends { id: string }>({ columnas, filas, vacio }: { columnas: Columna<T>[]; filas: T[]; vacio: string }) {
  const { t } = useLanguage()
  if (!filas.length) return <Vacio>{vacio}</Vacio>
  const clase = (c: Columna<T>) => cn(c.tipo === "final" && "text-right", c.extra && "hidden md:table-cell")
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {columnas.map((c) => (
            <TableHead key={c.titulo} className={clase(c)}>
              {/* En el celular la columna de acciones solo lleva los tres puntos. */}
              <span className={cn(c.titulo === t("common.actions") && "sr-only md:not-sr-only")}>{c.titulo}</span>
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {filas.map((f) => (
          <TableRow key={f.id}>
            {columnas.map((c) => (
              <TableCell key={c.titulo} className={cn(clase(c), c.tipo === "fuerte" && "font-medium")}>
                {c.ver(f)}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

export function Buscador({ valor, alCambiar, texto }: { valor: string; alCambiar: (v: string) => void; texto: string }) {
  return (
    <div className="relative w-full max-w-sm">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input type="search" className="pl-9" placeholder={texto} aria-label={texto} value={valor} onChange={(e) => alCambiar(e.target.value)} />
    </div>
  )
}

export function Filtro<V extends string>({
  valor,
  alCambiar,
  opciones,
  nombre,
}: {
  valor: V
  alCambiar: (v: V) => void
  opciones: [V, string][]
  nombre: string
}) {
  return (
    <Select value={valor} onValueChange={(v) => alCambiar(v as V)}>
      <SelectTrigger className="w-full sm:w-[200px]" aria-label={nombre}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {opciones.map(([v, texto]) => (
          <SelectItem key={v} value={v}>
            {texto}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export type Accion = { texto: string; icono: LucideIcon; hacer: () => void; grave?: boolean }

export function Acciones({ titulo, acciones }: { titulo: string; acciones: (Accion | false | null | undefined)[] }) {
  const { t } = useLanguage()
  const visibles = acciones.filter((a): a is Accion => Boolean(a))
  if (!visibles.length) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-8 w-8 p-0" aria-label={`${t("common.actions")}: ${titulo}`}>
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel className="max-w-56 truncate">{titulo}</DropdownMenuLabel>
        {visibles.map((a, i) => (
          <Fragment key={a.texto}>
            {a.grave && i > 0 && !visibles[i - 1].grave && <DropdownMenuSeparator />}
            <DropdownMenuItem onSelect={a.hacer} className={cn(a.grave && "text-red-600 focus:text-red-600 dark:text-red-400")}>
              <a.icono className="mr-2 h-4 w-4" />
              {a.texto}
            </DropdownMenuItem>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function Paginas({ page, pages, ir }: { page: number; pages: number; ir: (p: number) => void }) {
  const { t } = useLanguage()
  if (pages < 2) return null
  return (
    <div className="flex items-center justify-end gap-3 pt-4 text-sm">
      <span className="text-muted-foreground">{t("common.pageOf", { page, pages })}</span>
      <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => ir(page - 1)}>
        {t("common.previous")}
      </Button>
      <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => ir(page + 1)}>
        {t("common.next")}
      </Button>
    </div>
  )
}

/** El encabezado de cada página, con su acción principal a la derecha. */
export function Encabezado({ titulo, children }: { titulo: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-3xl font-bold tracking-tight">{titulo}</h1>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  )
}
