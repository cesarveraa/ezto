"use client"

import { Check, ChevronsUpDown } from "lucide-react"
import { useState } from "react"
import { Campo } from "@/components/formulario"
import { Button } from "@/components/ui/button"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { useDatos } from "@/lib/datos"
import { useLanguage } from "@/lib/idioma"
import type { Miembro } from "@/lib/tipos"
import { cn } from "@/lib/utils"

export function ElegirMiembro({
  valor,
  alCambiar,
  etiqueta,
  opcional,
  className,
}: {
  valor: Miembro | null
  alCambiar: (m: Miembro | null) => void
  etiqueta: string
  opcional?: string
  className?: string
}) {
  const { t, bs } = useLanguage()
  const [abierto, setAbierto] = useState(false)
  const miembros = useDatos<Miembro[]>("/members")
  const elegir = (m: Miembro | null) => {
    alCambiar(m)
    setAbierto(false)
  }
  return (
    <Campo nombre="member_id" etiqueta={etiqueta} className={className} ayuda={valor?.balance != null ? t("members.balanceOf", { amount: bs(valor.balance) }) : undefined}>
      {(p) => (
        <Popover open={abierto} onOpenChange={setAbierto} modal>
          <PopoverTrigger asChild>
            <Button {...p} type="button" variant="outline" role="combobox" aria-expanded={abierto} className="w-full justify-between font-normal">
              <span className={cn("truncate", !valor && "text-muted-foreground")}>{valor?.name ?? opcional ?? t("members.choose")}</span>
              <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
            <Command>
              <CommandInput placeholder={t("members.search")} />
              <CommandList>
                <CommandEmpty>{t("members.empty")}</CommandEmpty>
                <CommandGroup>
                  {opcional && (
                    <CommandItem value={opcional} onSelect={() => elegir(null)}>
                      <Check className={cn("mr-2 h-4 w-4", valor && "opacity-0")} />
                      {opcional}
                    </CommandItem>
                  )}
                  {miembros.data?.map((m) => (
                    <CommandItem key={m.id} value={`${m.name} ${m.email} ${m.number}`} onSelect={() => elegir(m)}>
                      <Check className={cn("mr-2 h-4 w-4 shrink-0", valor?.id !== m.id && "opacity-0")} />
                      <span className="truncate">{m.name}</span>
                      <span className="ml-auto pl-2 text-xs text-muted-foreground">{m.number}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      )}
    </Campo>
  )
}
