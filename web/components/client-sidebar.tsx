"use client"

import { Calendar, CreditCard, Dumbbell, LayoutDashboard, LogOut, Menu, MessageSquare, PanelLeft, UserCircle, type LucideIcon } from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useState } from "react"
import { LanguageToggle } from "@/components/language-toggle"
import { Logo } from "@/components/logo"
import { sinBarra } from "@/components/main-nav"
import { ThemeToggle } from "@/components/theme-toggle"
import { iniciales } from "@/components/user-nav"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { useAuth } from "@/lib/auth-context"
import { useLanguage, type Clave } from "@/lib/idioma"
import { cn } from "@/lib/utils"

const ITEMS: { href: string; icon: LucideIcon; label: Clave }[] = [
  { href: "/client", icon: LayoutDashboard, label: "client.dashboardTitle" },
  { href: "/client/profile", icon: UserCircle, label: "client.profileTitle" },
  { href: "/client/schedule", icon: Calendar, label: "client.schedule" },
  { href: "/client/classes", icon: Dumbbell, label: "client.classes" },
  { href: "/client/payments", icon: CreditCard, label: "client.payments" },
  { href: "/client/support", icon: MessageSquare, label: "client.support" },
]

function Contenido({ corta = false, alElegir }: { corta?: boolean; alElegir?: () => void }) {
  const { t } = useLanguage()
  const { user, logout } = useAuth()
  const router = useRouter()
  const ruta = sinBarra(usePathname())
  return (
    <>
      <nav className="flex-1 space-y-1 p-2">
        {ITEMS.map((i) => (
          <Link
            key={i.href}
            href={i.href}
            onClick={alElegir}
            title={corta ? t(i.label) : undefined}
            aria-label={corta ? t(i.label) : undefined}
            aria-current={ruta === i.href ? "page" : undefined}
            className={cn(
              "flex h-11 items-center gap-3 rounded-lg text-sm transition-colors hover:text-orange-500 md:h-9",
              corta ? "justify-center" : "px-3",
              ruta === i.href ? "bg-muted text-orange-600 dark:text-orange-500" : "text-muted-foreground",
            )}
          >
            <i.icon className="h-4 w-4 shrink-0" aria-hidden />
            {!corta && t(i.label)}
          </Link>
        ))}
      </nav>
      <div className={cn("flex items-center gap-1 border-t p-2", corta ? "flex-col" : "justify-between")}>
        <ThemeToggle />
        <LanguageToggle />
        <Button
          variant="ghost"
          size="icon"
          className="h-9 w-9"
          aria-label={t("common.logout")}
          title={t("common.logout")}
          onClick={() => {
            logout()
            router.replace("/login")
          }}
        >
          <LogOut className="h-4 w-4" />
        </Button>
      </div>
      <div className={cn("flex items-center gap-2 p-3 pt-1 text-sm", corta && "justify-center")}>
        <Avatar className="h-7 w-7">
          <AvatarFallback className="text-[11px]">{iniciales(user?.full_name ?? "")}</AvatarFallback>
        </Avatar>
        {!corta && <span className="truncate">{user?.full_name}</span>}
      </div>
    </>
  )
}

/** Barra lateral en pantallas grandes; en el celular, una barra arriba con el menú. */
export function ClientSidebar() {
  const { t } = useLanguage()
  const [corta, setCorta] = useState(false)
  const [abierta, setAbierta] = useState(false)
  return (
    <>
      <aside className={cn("sticky top-0 hidden h-screen shrink-0 flex-col border-r bg-background md:flex", corta ? "w-16" : "w-60")}>
        <div className={cn("flex h-16 items-center border-b", corta ? "justify-center" : "justify-between px-4")}>
          {!corta && <Logo />}
          <Button variant="ghost" size="icon" className="h-9 w-9" aria-label={t("common.menu")} aria-expanded={!corta} onClick={() => setCorta(!corta)}>
            <PanelLeft className="h-4 w-4" />
          </Button>
        </div>
        <Contenido corta={corta} />
      </aside>
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b bg-background px-4 md:hidden">
        <Logo />
        <Sheet open={abierta} onOpenChange={setAbierta}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={t("common.menu")}>
              <Menu className="h-5 w-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="flex w-72 flex-col gap-0 p-0">
            <SheetHeader className="flex h-14 justify-center border-b px-4 text-left">
              <SheetTitle>
                <Logo />
              </SheetTitle>
              <SheetDescription className="sr-only">{t("common.menu")}</SheetDescription>
            </SheetHeader>
            <Contenido alElegir={() => setAbierta(false)} />
          </SheetContent>
        </Sheet>
      </header>
    </>
  )
}
