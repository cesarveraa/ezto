"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { ErrorApi, pedir } from "@/lib/api"
import { useLanguage, type Clave } from "@/lib/idioma"

/** Trae datos de la API. La clave es la propia ruta. `cada` los vuelve a pedir solos, en milisegundos. */
export function useDatos<T>(ruta: string | null, { cada }: { cada?: number } = {}) {
  return useQuery<T>({
    queryKey: ["api", ruta],
    queryFn: () => pedir<T>("GET", ruta!),
    enabled: ruta !== null,
    refetchInterval: cada,
    placeholderData: (previo) => previo,
  })
}

/** El mensaje de un error en el idioma elegido; si no está traducido, el que dio el servidor. */
export function useMensajeError() {
  const { t, language } = useLanguage()
  return (e: unknown) => {
    if (!(e instanceof ErrorApi)) return t("errors.unknown")
    if (language === "es" && e.estado) return e.message
    const clave = `errors.${e.code}` as Clave
    const texto = t(clave)
    return texto === clave ? e.message : texto
  }
}

/**
 * Cambia algo en la API y avisa cómo salió. Después de un cambio se vuelve a pedir todo lo que está en pantalla:
 * una venta, por ejemplo, mueve el inventario, los pagos y el panel. Con `enFormulario`, el error lo muestra el formulario.
 */
export function useAccion<E = void, S = unknown>(hacer: (entrada: E) => Promise<S>, exito?: string | ((s: S) => string), enFormulario = false) {
  const cache = useQueryClient()
  const mensaje = useMensajeError()
  return useMutation<S, unknown, E>({
    mutationFn: hacer,
    onSuccess: (s) => {
      if (exito) toast.success(typeof exito === "string" ? exito : exito(s))
      return cache.invalidateQueries({ queryKey: ["api"] })
    },
    onError: (e) => {
      if (!enFormulario) toast.error(mensaje(e))
      return cache.invalidateQueries({ queryKey: ["api"] })
    },
  })
}
