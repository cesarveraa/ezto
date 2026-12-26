"use client"

import { CreditCard, Dumbbell, Footprints, Wallet, type LucideIcon } from "lucide-react"
import Link from "next/link"
import { Estado, Vacio } from "@/components/tabla"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { useAuth } from "@/lib/auth-context"
import { useDatos } from "@/lib/datos"
import { hoy, useLanguage } from "@/lib/idioma"
import type { MiFicha, Reserva } from "@/lib/tipos"

type Visita = { id: string; plan: string; entry: string; exit: string | null }

function Dato({ titulo, icono: Icono, valor, detalle, href }: { titulo: string; icono: LucideIcon; valor: string | number; detalle: string; href: string }) {
  return (
    <Link href={href} className="rounded-lg">
      <Card className="h-full transition-colors hover:border-orange-500">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">{titulo}</CardTitle>
          <Icono className="h-4 w-4 text-muted-foreground" aria-hidden />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">{valor}</div>
          <p className="text-xs text-muted-foreground">{detalle}</p>
        </CardContent>
      </Card>
    </Link>
  )
}

export default function ClientDashboard() {
  const { t, bs, fecha, hora } = useLanguage()
  const { user } = useAuth()
  const ficha = useDatos<MiFicha>("/members/me", { cada: 20_000 })
  const reservas = useDatos<Reserva[]>("/reservations")
  const visitas = useDatos<Visita[]>("/members/me/visits")
  const dia = (d: string) => (d === hoy() ? t("common.today") : fecha(d, { weekday: "long", day: "numeric", month: "short" }))
  const ahora = new Intl.DateTimeFormat("en-GB", { timeZone: "America/La_Paz", hour: "2-digit", minute: "2-digit" }).format(new Date())
  const proxima = reservas.data
    ?.filter((r) => r.status === "active" && `${r.reservation_date} ${r.start_time}` >= `${hoy()} ${ahora}`)
    .sort((a, b) => `${a.reservation_date} ${a.start_time}`.localeCompare(`${b.reservation_date} ${b.start_time}`))[0]
  const ultima = visitas.data?.[0]
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{t("client.dashboard.welcome", { name: user?.full_name.split(" ")[0] ?? "" })}</h1>
        {ficha.data && (
          <p className="mt-1 text-sm text-muted-foreground">
            {user?.gym_name}. {t("client.dashboard.number", { number: ficha.data.number })}
          </p>
        )}
      </div>
      <Estado consulta={ficha} alto={4}>
        {(f) => (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Dato
              titulo={t("client.dashboard.nextClass")}
              icono={Dumbbell}
              valor={proxima?.name ?? t("client.dashboard.noClass")}
              detalle={proxima ? `${dia(proxima.reservation_date)}, ${proxima.start_time}` : t("client.dashboard.seeSchedule")}
              href={proxima ? "/client/classes" : "/client/schedule"}
            />
            <Dato
              titulo={t("client.dashboard.visits")}
              icono={Footprints}
              valor={f.visits_this_month}
              detalle={f.inside ? t("client.dashboard.insideNow") : ultima ? t("client.dashboard.lastVisit", { date: fecha(ultima.entry, { day: "numeric", month: "long" }) }) : t("client.dashboard.noVisits")}
              href="#visitas"
            />
            <Dato
              titulo={t("client.dashboard.membershipStatus")}
              icono={CreditCard}
              valor={f.active ? (f.plan ?? "") : t("client.dashboard.noMembership")}
              detalle={
                f.pending_plan
                  ? t("client.dashboard.waiting", { plan: f.pending_plan })
                  : f.active && f.end_date
                    ? t("client.dashboard.until", { date: fecha(f.end_date) })
                    : t("client.dashboard.seePlans")
              }
              href="/client/payments"
            />
            <Dato titulo={t("client.dashboard.balance")} icono={Wallet} valor={bs(f.balance)} detalle={t("client.dashboard.balanceHelp")} href="/client/payments" />
          </div>
        )}
      </Estado>
      <Card id="visitas" className="max-w-2xl scroll-mt-20">
        <CardHeader>
          <CardTitle>{t("client.dashboard.myVisits")}</CardTitle>
        </CardHeader>
        <CardContent>
          <Estado consulta={visitas} vacio={(v) => !v.length && <Vacio>{t("client.dashboard.noVisits")}</Vacio>}>
            {(lista) => (
              <ul className="divide-y text-sm">
                {lista.slice(0, 8).map((v) => (
                  <li key={v.id} className="flex justify-between gap-4 py-3">
                    <span>{fecha(v.entry, { weekday: "long", day: "numeric", month: "long" })}</span>
                    <span className="text-right text-muted-foreground">
                      {t("dashboard.entered", { time: hora(v.entry) })}
                      {v.exit && `, ${t("dashboard.left", { time: hora(v.exit) })}`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Estado>
        </CardContent>
      </Card>
    </div>
  )
}
