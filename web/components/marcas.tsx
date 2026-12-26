"use client"

import { useId } from "react"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"

export function Marcas<V extends string>({ titulo, opciones, valor, alCambiar }: { titulo: string; opciones: [V, string][]; valor: V[]; alCambiar: (v: V[]) => void }) {
  const id = useId()
  return (
    <fieldset className="space-y-2 md:col-span-2">
      <legend className="text-sm font-medium leading-none">{titulo}</legend>
      <div className="grid gap-2 pt-1 sm:grid-cols-2">
        {opciones.map(([v, texto]) => (
          <div key={v} className="flex items-center space-x-2">
            <Checkbox id={`${id}-${v}`} checked={valor.includes(v)} onCheckedChange={(si) => alCambiar(si ? [...valor, v] : valor.filter((x) => x !== v))} />
            <Label htmlFor={`${id}-${v}`} className="font-normal">
              {texto}
            </Label>
          </div>
        ))}
      </div>
    </fieldset>
  )
}
