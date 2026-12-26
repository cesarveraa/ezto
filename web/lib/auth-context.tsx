"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { alCambiarSesion, guardarSesion, leerSesion, pedir, type Sesion, type Usuario } from "@/lib/api"

type Contexto = {
  user: Usuario | null
  loading: boolean
  login: (email: string, password: string) => Promise<Usuario>
  register: (datos: unknown) => Promise<Usuario>
  logout: () => Promise<void>
}

const AuthContext = createContext<Contexto | null>(null)

export const inicioDe = (u: Usuario) => (u.role === "gym_member" ? "/client" : "/dashboard")

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [sesion, setSesion] = useState<Sesion | null>(null)
  const [loading, setLoading] = useState(true)
  const cache = useQueryClient()

  useEffect(() => {
    setSesion(leerSesion())
    setLoading(false)
    return alCambiarSesion((s) => {
      if (!s) cache.clear()
      setSesion(s)
    })
  }, [cache])

  const abrir = useCallback(
    async (ruta: string, datos: unknown) => {
      const s = await pedir<Sesion>("POST", ruta, datos)
      cache.clear()
      guardarSesion(s)
      return s.user
    },
    [cache],
  )

  const valor = useMemo<Contexto>(
    () => ({
      user: sesion?.user ?? null,
      loading,
      login: (email, password) => abrir("/auth/login", { email, password }),
      register: (datos) => abrir("/auth/register", datos),
      logout: async () => {
        const refresh = leerSesion()?.refresh
        guardarSesion(null)
        if (refresh) await pedir("POST", "/auth/logout", { refresh }).catch(() => {})
      },
    }),
    [sesion, loading, abrir],
  )
  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const c = useContext(AuthContext)
  if (!c) throw new Error("useAuth va dentro de AuthProvider")
  return c
}
