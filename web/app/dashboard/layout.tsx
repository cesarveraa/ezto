"use client"

import { usePathname, useRouter } from "next/navigation"
import { useEffect } from "react"
import { LanguageToggle } from "@/components/language-toggle"
import { MainNav, PAGINAS, sinBarra } from "@/components/main-nav"
import { ThemeToggle } from "@/components/theme-toggle"
import { UserNav } from "@/components/user-nav"
import { useAuth } from "@/lib/auth-context"

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()
  const router = useRouter()
  const ruta = sinBarra(usePathname())
  const nivel = PAGINAS.find((p) => p.href === ruta)?.nivel ?? 1
  const destino = loading ? null : !user ? "/login" : user.role === "gym_member" ? "/client" : user.level < nivel ? "/dashboard" : null

  useEffect(() => {
    if (destino) router.replace(destino)
  }, [destino, router])

  if (loading || destino) return null
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="container flex h-16 items-center justify-between gap-2 px-4 md:px-8">
          <MainNav />
          <div className="flex items-center gap-1 sm:gap-2">
            <LanguageToggle />
            <ThemeToggle />
            <UserNav />
          </div>
        </div>
      </header>
      <main className="container flex-1 px-4 py-6 md:px-8">{children}</main>
    </div>
  )
}
