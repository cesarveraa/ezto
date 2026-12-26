import { cn } from "@/lib/utils"

const TONOS = {
  bien: "bg-green-100 text-green-800 dark:bg-green-900/50 dark:text-green-200",
  aviso: "bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100",
  mal: "bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200",
  nada: "bg-muted text-muted-foreground",
}

/** El estado de algo: siempre con palabras, el color solo acompaña. */
export function EstadoTexto({ tono, children }: { tono: keyof typeof TONOS; children: React.ReactNode }) {
  return <span className={cn("inline-block whitespace-nowrap rounded-full px-2 py-1 text-xs font-medium", TONOS[tono])}>{children}</span>
}
