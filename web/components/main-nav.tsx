"use client"

import { ChevronDown, CreditCard, Dumbbell, FileText, Key, LayoutDashboard, Menu, Settings, ShoppingBag, Tag, UserCog, Users, type LucideIcon } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { useAuth } from "@/lib/auth-context"
import { useLanguage, type Clave } from "@/lib/idioma"
import { cn } from "@/lib/utils"

/** Las páginas del panel y desde qué nivel de acceso se ven. */
export const PAGINAS: { href: string; label: Clave; icon: LucideIcon; nivel: number }[] = [
  { href: "/dashboard", label: "dashboard.overview", icon: LayoutDashboard, nivel: 1 },
  { href: "/dashboard/members", label: "members.title", icon: Users, nivel: 1 },
  { href: "/dashboard/classes", label: "classes.title", icon: Dumbbell, nivel: 1 },
  { href: "/dashboard/payments", label: "payments.title", icon: CreditCard, nivel: 2 },
  { href: "/dashboard/promotions", label: "promotions.title", icon: Tag, nivel: 2 },
  { href: "/dashboard/access-control", label: "accessControl.title", icon: Key, nivel: 1 },
  { href: "/dashboard/staff", label: "staff.title", icon: UserCog, nivel: 3 },
  { href: "/dashboard/store", label: "store.title", icon: ShoppingBag, nivel: 2 },
  { href: "/dashboard/reports", label: "reports.title", icon: FileText, nivel: 3 },
  { href: "/dashboard/gym-settings", label: "gymSettings.title", icon: Settings, nivel: 3 },
]

export const sinBarra = (ruta: string) => ruta.replace(/(.)\/$/, "$1")

export function MainNav() {
  const { t } = useLanguage()
  const { user } = useAuth()
  const ruta = sinBarra(usePathname())
  const items = PAGINAS.filter((i) => i.nivel <= (user?.level ?? 0))
  const color = (href: string) => (ruta === href ? "text-orange-600 dark:text-orange-500" : "text-muted-foreground")
  const lista = (cuales: typeof items) =>
    cuales.map((i) => (
      <DropdownMenuItem key={i.href} asChild>
        <Link href={i.href} className={cn("flex items-center", color(i.href))} aria-current={ruta === i.href ? "page" : undefined}>
          <i.icon className="mr-2 h-4 w-4" aria-hidden />
          {t(i.label)}
        </Link>
      </DropdownMenuItem>
    ))
  const resto = items.slice(5)

  return (
    <nav className="flex items-center">
      <div className="hidden items-center space-x-4 md:flex lg:space-x-6">
        {items.slice(0, 5).map((i) => (
          <Link
            key={i.href}
            href={i.href}
            aria-current={ruta === i.href ? "page" : undefined}
            className={cn("flex items-center whitespace-nowrap rounded-sm text-sm font-medium transition-colors hover:text-orange-500", color(i.href))}
          >
            <i.icon className="mr-2 hidden h-4 w-4 lg:block" aria-hidden />
            {t(i.label)}
          </Link>
        ))}
        {resto.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className={cn("px-2 text-sm font-medium", resto.some((i) => i.href === ruta) && color(ruta))}>
                {t("common.more")}
                <ChevronDown className="ml-1 h-4 w-4" aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>{lista(resto)}</DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild className="md:hidden">
          <Button variant="ghost" size="icon" aria-label={t("common.menu")}>
            <Menu className="h-5 w-5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-60 [&_a]:py-2.5">
          {lista(items)}
        </DropdownMenuContent>
      </DropdownMenu>
    </nav>
  )
}
