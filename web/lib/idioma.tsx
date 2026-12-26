"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"
import { en } from "@/lib/i18n/en"
import { es, type Textos } from "@/lib/i18n/es"

/** Todas las rutas a un texto: "members.title", "members.table.name"... Una clave mal escrita no compila. */
type Rutas<T> = { [K in keyof T & string]: T[K] extends string ? K : `${K}.${Rutas<T[K]>}` }[keyof T & string]
export type Clave = Rutas<Textos>
export type Language = "es" | "en"

const TEXTOS: Record<Language, Textos> = { es, en }
const ZONA = "America/La_Paz"

type Contexto = {
  language: Language
  setLanguage: (l: Language) => void
  /** Texto de una clave. Reemplaza los {huecos} con los valores que se den. */
  t: (clave: Clave, valores?: Record<string, string | number>) => string
  bs: (monto: number) => string
  /** Una fecha sola (2026-05-31) no tiene zona; un instante se muestra en la hora de La Paz. */
  fecha: (valor: string, forma?: Intl.DateTimeFormatOptions) => string
  hora: (instante: string) => string
}

const LanguageContext = createContext<Contexto | null>(null)

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, cambiar] = useState<Language>("es")

  useEffect(() => {
    if (localStorage.getItem("language") === "en") cambiar("en")
  }, [])
  useEffect(() => {
    document.documentElement.lang = language
  }, [language])

  const setLanguage = useCallback((l: Language) => {
    localStorage.setItem("language", l)
    cambiar(l)
  }, [])

  const valor = useMemo<Contexto>(() => {
    const local = language === "es" ? "es-BO" : "en-GB"
    const numero = new Intl.NumberFormat(local, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    return {
      language,
      setLanguage,
      t: (clave, valores) => {
        const texto = clave.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], TEXTOS[language])
        if (typeof texto !== "string") return clave
        return valores ? texto.replace(/\{(\w+)\}/g, (_, k) => String(valores[k] ?? "")) : texto
      },
      bs: (monto) => `Bs ${numero.format(monto)}`,
      fecha: (v, forma = { day: "2-digit", month: "short", year: "numeric" }) =>
        new Intl.DateTimeFormat(local, { ...forma, timeZone: v.length === 10 ? "UTC" : ZONA }).format(new Date(v)),
      hora: (v) => new Intl.DateTimeFormat(local, { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: ZONA }).format(new Date(v)),
    }
  }, [language, setLanguage])

  return <LanguageContext.Provider value={valor}>{children}</LanguageContext.Provider>
}

export function useLanguage() {
  const c = useContext(LanguageContext)
  if (!c) throw new Error("useLanguage va dentro de LanguageProvider")
  return c
}

/** Hoy en La Paz, como 2026-05-31. */
export const hoy = () => new Intl.DateTimeFormat("en-CA", { timeZone: ZONA }).format(new Date())

export function masDias(dia: string, n: number) {
  const d = new Date(`${dia}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
