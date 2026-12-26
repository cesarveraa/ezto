"use client"

import { createContext, useContext, useEffect, useId, useState } from "react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { ErrorApi } from "@/lib/api"
import { useMensajeError } from "@/lib/datos"
import { useLanguage } from "@/lib/idioma"
import { cn } from "@/lib/utils"

/** Los errores que devolvió el servidor para cada campo. */
const Errores = createContext<Record<string, string>>({})

/** Un formulario en una ventana. Se cierra solo cuando el servidor acepta los datos; si no, muestra qué revisar. */
export function Formulario({
  abierto,
  cerrar,
  titulo,
  detalle,
  boton,
  enviar,
  children,
  ancho,
  listo = true,
}: {
  abierto: boolean
  cerrar: () => void
  titulo: string
  detalle?: string
  boton: string
  enviar: () => Promise<unknown>
  children: React.ReactNode
  ancho?: string
  /** Falso mientras falte algo que se ve en la propia ventana. */
  listo?: boolean
}) {
  const { t, language } = useLanguage()
  const mensaje = useMensajeError()
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<unknown>(null)
  useEffect(() => {
    if (abierto) setError(null)
  }, [abierto])
  const campos = error instanceof ErrorApi ? error.campos : {}

  return (
    <Dialog open={abierto} onOpenChange={(si) => !si && !enviando && cerrar()}>
      <DialogContent className={cn("sm:max-w-[480px]", ancho)}>
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription className={cn(!detalle && "sr-only")}>{detalle ?? titulo}</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={async (e) => {
            e.preventDefault()
            setEnviando(true)
            setError(null)
            try {
              await enviar()
              cerrar()
            } catch (x) {
              setError(x)
            } finally {
              setEnviando(false)
            }
          }}
        >
          <Errores.Provider value={campos}>{children}</Errores.Provider>
          {error != null && (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              {(language === "es" && campos.body) || mensaje(error)}
            </p>
          )}
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={cerrar} disabled={enviando}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={enviando || !listo}>
              {enviando ? t("common.saving") : boton}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Muestra los errores de campos fuera de una ventana, por ejemplo en el registro. */
export const ProveedorErrores = Errores.Provider

export function Campo({
  nombre,
  etiqueta,
  ayuda,
  className,
  children,
}: {
  nombre: string
  etiqueta: string
  ayuda?: string
  className?: string
  children: (props: { id: string; "aria-invalid": boolean; "aria-describedby": string | undefined }) => React.ReactNode
}) {
  const id = useId()
  const { t, language } = useLanguage()
  const errores = useContext(Errores)
  const mensaje = errores[nombre] ?? Object.entries(errores).find(([k]) => k.endsWith(`.${nombre}`))?.[1]
  const error = mensaje && language !== "es" ? t("errors.field") : mensaje
  const pie = error ?? ayuda
  return (
    <div className={cn("space-y-2", className)}>
      <Label htmlFor={id}>{etiqueta}</Label>
      {children({ id, "aria-invalid": Boolean(error), "aria-describedby": pie ? `${id}-pie` : undefined })}
      {pie && (
        <p id={`${id}-pie`} className={cn("text-xs text-muted-foreground", error && "text-red-600 dark:text-red-400")}>
          {pie}
        </p>
      )}
    </div>
  )
}

type Comun = { nombre: string; etiqueta: string; ayuda?: string; className?: string }

export function CampoTexto({
  nombre,
  etiqueta,
  ayuda,
  className,
  valor,
  alCambiar,
  ...resto
}: Comun & { valor: string; alCambiar: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  return (
    <Campo {...{ nombre, etiqueta, ayuda, className }}>
      {(p) => <Input {...p} {...resto} name={nombre} value={valor} onChange={(e) => alCambiar(e.target.value)} />}
    </Campo>
  )
}

/** Un número que se escribe como texto, para poder dejarlo vacío mientras se edita. */
export function CampoNumero(props: Omit<React.ComponentProps<typeof CampoTexto>, "type">) {
  return <CampoTexto inputMode="decimal" step="any" min={0} required {...props} type="number" />
}

export function CampoLargo({ nombre, etiqueta, ayuda, className, valor, alCambiar, ...resto }: Comun & { valor: string; alCambiar: (v: string) => void } & Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange">) {
  return (
    <Campo {...{ nombre, etiqueta, ayuda, className }}>
      {(p) => <Textarea {...p} {...resto} name={nombre} value={valor} onChange={(e) => alCambiar(e.target.value)} />}
    </Campo>
  )
}

export function CampoOpcion<V extends string>({
  nombre,
  etiqueta,
  ayuda,
  className,
  valor,
  alCambiar,
  opciones,
  vacio,
}: Comun & { valor: V | ""; alCambiar: (v: V) => void; opciones: [V, string][]; vacio?: string }) {
  return (
    <Campo {...{ nombre, etiqueta, ayuda, className }}>
      {(p) => (
        <Select value={valor} onValueChange={(v) => alCambiar(v as V)}>
          <SelectTrigger {...p}>
            <SelectValue placeholder={vacio} />
          </SelectTrigger>
          <SelectContent>
            {opciones.map(([v, texto]) => (
              <SelectItem key={v} value={v}>
                {texto}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Campo>
  )
}

export function CampoSiNo({ etiqueta, ayuda, valor, alCambiar }: { etiqueta: string; ayuda?: string; valor: boolean; alCambiar: (v: boolean) => void }) {
  const id = useId()
  return (
    <div className="flex items-center justify-between gap-4 rounded-md border p-3">
      <div>
        <Label htmlFor={id}>{etiqueta}</Label>
        {ayuda && <p className="mt-1 text-xs text-muted-foreground">{ayuda}</p>}
      </div>
      <Switch id={id} checked={valor} onCheckedChange={alCambiar} />
    </div>
  )
}

export type Pregunta = { titulo: string; detalle: string; boton: string; hacer: () => Promise<unknown>; /** Para lo que se confirma pero no borra nada. */ normal?: boolean }

/** Pregunta antes de algo que no se puede deshacer y dice qué va a pasar. */
export function Confirmar({ pregunta, cerrar }: { pregunta: Pregunta | null; cerrar: () => void }) {
  const { t } = useLanguage()
  // Mientras se cierra se sigue mostrando el último texto, para que la ventana no parpadee vacía.
  const [ultima, setUltima] = useState(pregunta)
  if (pregunta && pregunta !== ultima) setUltima(pregunta)
  return (
    <AlertDialog open={pregunta !== null} onOpenChange={(si) => !si && cerrar()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{ultima?.titulo}</AlertDialogTitle>
          <AlertDialogDescription>{ultima?.detalle}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("common.goBack")}</AlertDialogCancel>
          <AlertDialogAction
            className={cn(!ultima?.normal && "bg-red-600 text-white hover:bg-red-700")}
            onClick={() => {
              pregunta?.hacer().catch(() => {})
              cerrar()
            }}
          >
            {ultima?.boton}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** Los datos de un formulario. `campo("name")` da lo que necesita un `Campo*` para leerlos y cambiarlos. */
export function useCampos<T extends object>(inicial: T) {
  const [datos, setDatos] = useState(inicial)
  const campo = <K extends keyof T & string>(nombre: K) => ({
    nombre,
    valor: datos[nombre],
    alCambiar: (v: T[K]) => setDatos((d) => ({ ...d, [nombre]: v })),
  })
  return { datos, setDatos, campo }
}
