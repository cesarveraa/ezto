"use client"

import { BarChart3, Calendar, Check, Clock, ConciergeBell, CreditCard, Dumbbell, Shield, Smartphone, UserCog, UserRound, Users } from "lucide-react"
import Link from "next/link"
import { CabeceraPublica, NARANJA } from "@/components/cabecera-publica"
import { Logo } from "@/components/logo"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { DEMO } from "@/lib/api"
import { useLanguage } from "@/lib/idioma"

const REPO = "https://github.com/cesarveraa/ezto"
const DEMOSTRACION = "https://cesarveraa.github.io/ezto/login/"

const CARACTERISTICAS = [
  ["users", Users],
  ["payments", CreditCard],
  ["stats", BarChart3],
  ["bookings", Calendar],
  ["mobile", Smartphone],
  ["security", Shield],
] as const

const PERSONAS = [
  ["owner", UserCog],
  ["reception", ConciergeBell],
  ["trainer", Dumbbell],
  ["member", UserRound],
] as const

function Seccion({ id, titulo, gris, children }: { id: string; titulo: string; gris?: boolean; children: React.ReactNode }) {
  return (
    <section id={id} className={`w-full scroll-mt-16 py-12 md:py-24 ${gris ? "bg-gray-100 dark:bg-gray-800" : "bg-white dark:bg-gray-900"}`}>
      <div className="container px-4 md:px-6">
        <h2 className="mb-12 text-balance text-center text-3xl font-bold tracking-tighter">{titulo}</h2>
        {children}
      </div>
    </section>
  )
}

export default function LandingPage() {
  const { t } = useLanguage()
  const demo = DEMO ? "/login" : DEMOSTRACION
  const usos = [
    { id: "basic", lineas: [1, 2, 3], href: demo },
    { id: "pro", lineas: [1, 2, 3, 4], href: `${REPO}#readme` },
    { id: "enterprise", lineas: [1, 2, 3, 4, 5], href: REPO },
  ] as const

  return (
    <div className="flex min-h-screen flex-col">
      <CabeceraPublica />
      <main className="flex-1">
        <section className="w-full bg-gray-900 py-12 dark:bg-gray-950 md:py-24 lg:py-32">
          <div className="container px-4 md:px-6">
            <div className="flex flex-col items-center gap-4 text-center">
              <h1 className="text-balance text-3xl font-bold tracking-tighter text-white sm:text-4xl md:text-5xl lg:text-6xl/none">
                {t("landing.hero.title")}
              </h1>
              <p className="mx-auto max-w-[700px] text-balance text-gray-400 md:text-xl">{t("landing.hero.subtitle")}</p>
              <div className="flex flex-col gap-2 min-[400px]:flex-row">
                <Button asChild className={NARANJA}>
                  {DEMO ? <Link href="/login">{t("landing.hero.demo")}</Link> : <Link href="/register">{t("landing.hero.start")}</Link>}
                </Button>
                <Button asChild variant="outline" className="border-white bg-transparent text-white hover:bg-white hover:text-gray-900">
                  <a href="#pricing">{t("landing.hero.plans")}</a>
                </Button>
              </div>
            </div>
          </div>
        </section>

        <Seccion id="features" titulo={t("landing.features.title")}>
          <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3">
            {CARACTERISTICAS.map(([id, Icono]) => (
              <Card key={id} className="bg-white dark:bg-gray-800">
                <CardContent className="p-6">
                  <Icono className="mb-4 h-12 w-12 text-orange-500" aria-hidden />
                  <h3 className="mb-2 text-xl font-bold">{t(`landing.features.${id}.title`)}</h3>
                  <p className="text-gray-600 dark:text-gray-300">{t(`landing.features.${id}.description`)}</p>
                  <ul className="mt-4 space-y-2">
                    <li className="flex items-start">
                      <Shield className="mr-2 mt-0.5 h-5 w-5 shrink-0 text-green-500" aria-hidden />
                      {t(`landing.features.${id}.point1`)}
                    </li>
                    <li className="flex items-start">
                      <Clock className="mr-2 mt-0.5 h-5 w-5 shrink-0 text-green-500" aria-hidden />
                      {t(`landing.features.${id}.point2`)}
                    </li>
                  </ul>
                </CardContent>
              </Card>
            ))}
          </div>
        </Seccion>

        <Seccion id="pricing" titulo={t("pricing.title")} gris>
          <div className="grid gap-8 md:grid-cols-3">
            {usos.map(({ id, lineas, href }) => (
              <Card key={id} className="flex flex-col">
                <CardHeader>
                  <CardTitle>{t(`pricing.${id}.name`)}</CardTitle>
                  <CardDescription>{t(`pricing.${id}.description`)}</CardDescription>
                </CardHeader>
                <CardContent className="flex-grow">
                  <p className="mb-4 text-3xl font-bold">{t(`pricing.${id}.price`)}</p>
                  <ul className="space-y-2">
                    {lineas.map((n) => (
                      <li key={n} className="flex items-start">
                        <Check className="mr-2 mt-1 h-4 w-4 shrink-0 text-green-500" aria-hidden />
                        {t(`pricing.${id}.feature${n}` as "pricing.basic.feature1")}
                      </li>
                    ))}
                  </ul>
                </CardContent>
                <CardFooter>
                  <Button asChild className="w-full">
                    <Link href={href}>{t(`pricing.${id}.button`)}</Link>
                  </Button>
                </CardFooter>
              </Card>
            ))}
          </div>
        </Seccion>

        <Seccion id="testimonials" titulo={t("audience.title")}>
          <div className="grid gap-8 md:grid-cols-2">
            {PERSONAS.map(([id, Icono]) => (
              <Card key={id}>
                <CardContent className="pt-6">
                  <div className="mb-4 flex items-center">
                    <span className="mr-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
                      <Icono className="h-6 w-6 text-orange-500" aria-hidden />
                    </span>
                    <div>
                      <h3 className="font-semibold">{t(`audience.${id}.name`)}</h3>
                      <p className="text-sm text-gray-500 dark:text-gray-400">{t(`audience.${id}.role`)}</p>
                    </div>
                  </div>
                  <p className="text-gray-700 dark:text-gray-300">{t(`audience.${id}.content`)}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </Seccion>

        <Seccion id="blog" titulo={t("blog.title")} gris>
          <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
            {(["post1", "post2", "post3"] as const).map((id) => (
              <Card key={id} className="flex flex-col">
                <CardHeader>
                  <CardTitle className="text-balance leading-tight">{t(`blog.${id}.title`)}</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-grow flex-col justify-between gap-4">
                  <p className="text-gray-700 dark:text-gray-300">{t(`blog.${id}.excerpt`)}</p>
                  <Link href={`/blog/${id}`} className="text-orange-600 hover:underline dark:text-orange-500">
                    {t("blog.readMore")}
                  </Link>
                </CardContent>
              </Card>
            ))}
          </div>
        </Seccion>
      </main>
      <footer className="w-full border-t bg-gray-900 py-6">
        <div className="container flex flex-col items-center justify-between gap-4 px-4 md:flex-row md:px-6">
          <Logo className="text-white" />
          <p className="text-sm text-gray-400">
            {t("footer.copyright")}.{" "}
            <a href={REPO} className="underline hover:text-white">
              {t("footer.source")}
            </a>
          </p>
        </div>
      </footer>
    </div>
  )
}
