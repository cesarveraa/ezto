"use client"

import { Activity, CreditCard, Download, DollarSign, TriangleAlert, Users, type LucideIcon } from "lucide-react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { useState } from "react"
import { Encabezado, Estado, Tabla, Vacio } from "@/components/tabla"
import { Periodo, ultimos } from "@/components/periodo"
import { iniciales } from "@/components/user-nav"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { descargar } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import { useAccion, useDatos } from "@/lib/datos"
import { useLanguage } from "@/lib/idioma"
import type { Gimnasio, Mes, Panel } from "@/lib/tipos"

const Espera = () => <Skeleton className="h-[300px] w-full" />
const Barras = dynamic(() => import("@/components/graficos").then((m) => m.Barras), { ssr: false, loading: Espera })
const Linea = dynamic(() => import("@/components/graficos").then((m) => m.Linea), { ssr: false, loading: Espera })
const Ranking = dynamic(() => import("@/components/graficos").then((m) => m.Ranking), { ssr: false, loading: Espera })

function Numero({ titulo, icono: Icono, valor, detalle, href }: { titulo: string; icono: LucideIcon; valor: string | number; detalle: string; href?: string }) {
  const tarjeta = (
    <Card className={href && "h-full transition-colors hover:border-orange-500"}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">{titulo}</CardTitle>
        <Icono className="h-4 w-4 text-muted-foreground" aria-hidden />
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold">{valor}</div>
        <p className="text-xs text-muted-foreground">{detalle}</p>
      </CardContent>
    </Card>
  )
  return href ? (
    <Link href={href} className="rounded-lg">
      {tarjeta}
    </Link>
  ) : (
    tarjeta
  )
}

function Tarjeta({ titulo, className, children }: { titulo: string; className?: string; children: React.ReactNode }) {
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>{titulo}</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

export default function DashboardPage() {
  const { t, bs, fecha, hora } = useLanguage()
  const { user } = useAuth()
  const nivel = user?.level ?? 0
  const [rango, setRango] = useState(() => ultimos(14))
  const panel = useDatos<Panel>(`/dashboard?start=${rango.start}&end=${rango.end}`, { cada: 15_000 })
  const gym = useDatos<Gimnasio>("/gym")
  const bajar = useAccion(() => descargar(`/reports/financial?start=${rango.start}&end=${rango.end}&format=csv`, `ezto-${rango.start}-${rango.end}.csv`))

  return (
    <div className="space-y-4">
      <Encabezado titulo={t("dashboard.overview")}>
        <Periodo valor={rango} alCambiar={setRango} />
        {nivel >= 3 && (
          <Button onClick={() => bajar.mutate()} disabled={bajar.isPending}>
            <Download className="mr-2 h-4 w-4" aria-hidden />
            {t("dashboard.downloadReport")}
          </Button>
        )}
      </Encabezado>
      <Tabs defaultValue="overview" className="space-y-4">
        {nivel >= 3 && (
          <TabsList>
            <TabsTrigger value="overview">{t("dashboard.overview")}</TabsTrigger>
            <TabsTrigger value="analytics">{t("dashboard.analytics")}</TabsTrigger>
            <TabsTrigger value="reports">{t("dashboard.reports")}</TabsTrigger>
          </TabsList>
        )}
        <TabsContent value="overview">
          <Estado consulta={panel} alto={8}>
            {(p) => (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Numero
                    titulo={t("dashboard.stats.activeMembers")}
                    icono={Users}
                    valor={p.active_members}
                    detalle={gym.data ? t("dashboard.stats.insideOf", { n: p.inside, capacity: gym.data.capacity }) : t("dashboard.stats.inside", { n: p.inside })}
                    href="/dashboard/members"
                  />
                  {p.revenue !== null && <Numero titulo={t("dashboard.stats.revenue")} icono={DollarSign} valor={bs(p.revenue)} detalle={t("dashboard.stats.period")} href="/dashboard/payments" />}
                  <Numero titulo={t("dashboard.stats.dailyActivity")} icono={Activity} valor={p.today_visits} detalle={t("dashboard.stats.dailyDetail")} href="/dashboard/access-control" />
                  <Numero
                    titulo={t("dashboard.stats.pendingPayments")}
                    icono={CreditCard}
                    valor={p.pending_payments}
                    detalle={t("dashboard.stats.pendingDetail")}
                    href={nivel >= 2 ? "/dashboard/payments?status=pending" : undefined}
                  />
                </div>
                {p.open_alerts > 0 && (
                  <Link
                    href="/dashboard/access-control?tab=alerts"
                    className="flex items-center gap-2 rounded-lg border border-orange-500/50 bg-orange-500/10 px-4 py-3 text-sm font-medium hover:bg-orange-500/20"
                  >
                    <TriangleAlert className="h-4 w-4 shrink-0 text-orange-600 dark:text-orange-500" aria-hidden />
                    {t("dashboard.stats.openAlerts")}: {p.open_alerts}
                  </Link>
                )}
                <div className="grid gap-4 lg:grid-cols-7">
                  <Tarjeta titulo={t("dashboard.visitsPerDay")} className="lg:col-span-4">
                    <Barras
                      titulo={t("dashboard.visitsPerDay")}
                      nombre={t("dashboard.visits")}
                      alto={350}
                      datos={p.activity.map((a) => ({
                        etiqueta: fecha(a.day, { day: "numeric", month: "short" }),
                        detalle: fecha(a.day, { weekday: "long", day: "numeric", month: "long" }),
                        valor: a.total,
                      }))}
                    />
                  </Tarjeta>
                  <Tarjeta titulo={t("dashboard.recentAccess")} className="lg:col-span-3">
                    {p.recent.length ? (
                      <ul className="space-y-6">
                        {p.recent.map((v) => (
                          <li key={v.id} className="flex items-center gap-4">
                            <Avatar className="h-9 w-9">
                              <AvatarFallback className="text-xs">{iniciales(v.name)}</AvatarFallback>
                            </Avatar>
                            <div className="min-w-0 flex-1 space-y-1">
                              <p className="truncate text-sm font-medium leading-none">{v.name}</p>
                              <p className="truncate text-sm text-muted-foreground">{v.plan}</p>
                            </div>
                            <p className="text-right text-sm text-muted-foreground">
                              {t("dashboard.entered", { time: hora(v.entry) })}
                              {v.exit && <span className="block">{t("dashboard.left", { time: hora(v.exit) })}</span>}
                            </p>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <Vacio>{t("dashboard.noAccess")}</Vacio>
                    )}
                  </Tarjeta>
                </div>
              </div>
            )}
          </Estado>
        </TabsContent>
        {nivel >= 3 && (
          <>
            <TabsContent value="analytics">
              <Analiticas />
            </TabsContent>
            <TabsContent value="reports">
              <Resumen />
            </TabsContent>
          </>
        )}
      </Tabs>
    </div>
  )
}

type Analitica = { months: Mes[]; peak_hours: { hour: number; visits: number }[] }

function Analiticas() {
  const { t, bs, fecha } = useLanguage()
  const datos = useDatos<Analitica>("/dashboard/analytics?months=6")
  const clases = useDatos<{ class: string; attendance: number }[]>("/classes/attendance?days=30")
  const mes = (m: string) => ({ etiqueta: fecha(`${m}-01`, { month: "short" }), detalle: fecha(`${m}-01`, { month: "long", year: "numeric" }) })
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Tarjeta titulo={t("dashboard.analyticsSection.membershipGrowth")}>
        <Estado consulta={datos} alto={6}>
          {(d) => (
            <Linea
              titulo={t("dashboard.analyticsSection.membershipGrowth")}
              nombre={t("dashboard.analyticsSection.members")}
              datos={d.months.map((m) => ({ ...mes(m.month), valor: m.members }))}
            />
          )}
        </Estado>
      </Tarjeta>
      <Tarjeta titulo={t("dashboard.analyticsSection.revenueOverTime")}>
        <Estado consulta={datos} alto={6}>
          {(d) => (
            <Barras
              titulo={t("dashboard.analyticsSection.revenueOverTime")}
              nombre={t("dashboard.analyticsSection.revenue")}
              ver={bs}
              eje={(n) => (n >= 1000 ? `${n / 1000}k` : String(n))}
              datos={d.months.map((m) => ({ ...mes(m.month), valor: m.revenue }))}
            />
          )}
        </Estado>
      </Tarjeta>
      <Tarjeta titulo={t("dashboard.analyticsSection.classAttendance")}>
        <Estado consulta={clases} alto={6} vacio={(d) => !d.length && <Vacio>{t("dashboard.analyticsSection.noClasses")}</Vacio>}>
          {(d) => <Ranking titulo={t("dashboard.analyticsSection.classAttendance")} datos={d.map((c) => ({ etiqueta: c.class, valor: c.attendance }))} />}
        </Estado>
      </Tarjeta>
      <Tarjeta titulo={t("dashboard.analyticsSection.peakHours")}>
        <Estado consulta={datos} alto={6}>
          {(d) => (
            <Barras
              titulo={t("dashboard.analyticsSection.peakHours")}
              nombre={t("dashboard.visits")}
              datos={d.peak_hours.map((h) => ({ etiqueta: `${h.hour}h`, detalle: `${h.hour}:00 – ${h.hour + 1}:00`, valor: h.visits }))}
            />
          )}
        </Estado>
      </Tarjeta>
    </div>
  )
}

function Resumen() {
  const { t, bs, fecha } = useLanguage()
  const datos = useDatos<Analitica>("/dashboard/analytics?months=12")
  return (
    <Tarjeta titulo={t("dashboard.reportsSection.title")}>
      <Estado consulta={datos} alto={8}>
        {(d) => (
          <Tabla
            vacio=""
            filas={[...d.months].reverse().map((m) => ({ ...m, id: m.month }))}
            columnas={[
              { titulo: t("dashboard.reportsSection.columns.month"), tipo: "fuerte", ver: (m) => <span className="first-letter:uppercase inline-block">{fecha(`${m.month}-01`, { month: "long", year: "numeric" })}</span> },
              { titulo: t("dashboard.stats.activeMembers"), ver: (m) => m.members },
              { titulo: t("dashboard.reportsSection.columns.newMembers"), ver: (m) => m.new_members, extra: true },
              { titulo: t("dashboard.reportsSection.columns.avgAttendance"), ver: (m) => m.avg_attendance, extra: true },
              { titulo: t("dashboard.reportsSection.columns.totalRevenue"), tipo: "final", ver: (m) => bs(m.revenue) },
            ]}
          />
        )}
      </Estado>
    </Tarjeta>
  )
}
