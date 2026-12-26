"use client"

import Link from "next/link"
import { LanguageToggle } from "@/components/language-toggle"
import { Logo } from "@/components/logo"
import { ThemeToggle } from "@/components/theme-toggle"
import { Button } from "@/components/ui/button"
import { inicioDe, useAuth } from "@/lib/auth-context"
import { useLanguage } from "@/lib/idioma"

export const NARANJA = "bg-orange-500 text-white hover:bg-orange-600"

export function CabeceraPublica({ entrar = true }: { entrar?: boolean }) {
  const { t } = useLanguage()
  const { user } = useAuth()
  const enlaces = [
    ["features", t("nav.features")],
    ["pricing", t("nav.pricing")],
    ["testimonials", t("nav.testimonials")],
    ["blog", t("nav.blog")],
  ]
  return (
    <header className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container flex h-16 items-center justify-between gap-2 px-4 md:px-8">
        <Link href="/" className="rounded-md">
          <Logo />
        </Link>
        <nav className="hidden gap-6 lg:flex">
          {enlaces.map(([id, texto]) => (
            <Link key={id} href={`/#${id}`} className="text-sm font-medium hover:text-orange-500">
              {texto}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-1 sm:gap-2">
          <LanguageToggle />
          <ThemeToggle />
          {user ? (
            <Button asChild className={NARANJA}>
              <Link href={inicioDe(user)}>{t("client.dashboardTitle")}</Link>
            </Button>
          ) : (
            entrar && (
              <>
                <Button variant="ghost" asChild className="px-2 sm:px-4">
                  <Link href="/login">{t("common.signIn")}</Link>
                </Button>
                <Button asChild className={`hidden sm:inline-flex ${NARANJA}`}>
                  <Link href="/register">{t("common.signUp")}</Link>
                </Button>
              </>
            )
          )}
        </div>
      </div>
    </header>
  )
}
