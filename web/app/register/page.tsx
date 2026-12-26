"use client"

import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { CabeceraPublica } from "@/components/cabecera-publica"
import { CampoNumero, CampoOpcion, CampoTexto, ProveedorErrores } from "@/components/formulario"
import { Marcas } from "@/components/marcas"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { ErrorApi, pedir } from "@/lib/api"
import { inicioDe, useAuth } from "@/lib/auth-context"
import { useMensajeError } from "@/lib/datos"
import { useLanguage } from "@/lib/idioma"
import type { Servicio } from "@/lib/tipos"

const SERVICIOS: Servicio[] = ["weights", "cardio", "groupClasses", "personalTraining"]
const METAS = ["loseWeight", "gainMuscle", "improveHealth"] as const
const ACTIVIDADES = ["groupClasses", "weights", "cardio", "yoga"] as const

export default function RegisterPage() {
  const { t } = useLanguage()
  const router = useRouter()
  const { register, user } = useAuth()
  const mensaje = useMensajeError()
  const [tipo, setTipo] = useState<"gym_owner" | "gym_member" | "">("")
  const [d, setD] = useState({ full_name: "", email: "", password: "", repetida: "", phone: "" })
  const [g, setG] = useState({ name: "", address: "", phone: "", opening_hours: "", capacity: "", social_media: "" })
  const [servicios, setServicios] = useState<Servicio[]>([])
  const [m, setM] = useState({ gym_id: "", membership_number: "", birth_date: "", gender: "" as "" | "female" | "male" | "other" })
  const [metas, setMetas] = useState<(typeof METAS)[number][]>([])
  const [actividades, setActividades] = useState<(typeof ACTIVIDADES)[number][]>([])
  const [error, setError] = useState<unknown>(null)
  const [enviando, setEnviando] = useState(false)
  const formulario = useRef<HTMLFormElement>(null)
  const gimnasios = useQuery({ queryKey: ["gimnasios"], queryFn: () => pedir<{ id: string; name: string }[]>("GET", "/auth/gyms") })

  useEffect(() => {
    if (user) router.replace(inicioDe(user))
  }, [user, router])

  const campo = <T extends object>(datos: T, poner: (x: T) => void, nombre: keyof T & string) => ({
    nombre,
    valor: datos[nombre] as string,
    alCambiar: (v: string) => poner({ ...datos, [nombre]: v }),
  })

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (d.password !== d.repetida) {
      setError(new ErrorApi(422, "invalid_data", t("auth.register.passwordsDiffer"), { repetida: t("auth.register.passwordsDiffer") }))
      return
    }
    setEnviando(true)
    setError(null)
    try {
      await register({
        full_name: d.full_name,
        email: d.email,
        password: d.password,
        phone: d.phone,
        user_type: tipo,
        ...(tipo === "gym_owner"
          ? { gym_info: { ...g, capacity: Number(g.capacity), services_offered: servicios } }
          : { member_info: { ...m, gender: m.gender || null, training_goals: metas, activity_preferences: actividades } }),
      })
    } catch (x) {
      setError(x)
      setEnviando(false)
      requestAnimationFrame(() => formulario.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus())
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-gray-100 dark:bg-gray-900">
      <CabeceraPublica entrar={false} />
      <main className="flex flex-grow items-center justify-center p-4">
        <Card className="w-full max-w-4xl">
          <CardHeader>
            <CardTitle className="text-2xl font-bold">
              <h1>{t("auth.register.title")}</h1>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ProveedorErrores value={error instanceof ErrorApi ? error.campos : {}}>
              <form ref={formulario} onSubmit={enviar} className="space-y-8">
                <section className="space-y-4">
                  <h2 className="text-xl font-semibold">{t("auth.register.generalInfo")}</h2>
                  <div className="grid gap-4 md:grid-cols-2">
                    <CampoTexto {...campo(d, setD, "full_name")} etiqueta={t("auth.register.fullName")} autoComplete="name" required minLength={3} />
                    <CampoTexto {...campo(d, setD, "email")} etiqueta={t("auth.register.email")} type="email" autoComplete="email" required />
                    <CampoTexto {...campo(d, setD, "password")} etiqueta={t("auth.register.password")} ayuda={t("auth.register.passwordHelp")} type="password" autoComplete="new-password" required minLength={8} />
                    <CampoTexto {...campo(d, setD, "repetida")} etiqueta={t("auth.register.confirmPassword")} type="password" autoComplete="new-password" required />
                    <CampoTexto {...campo(d, setD, "phone")} etiqueta={t("auth.register.phone")} type="tel" autoComplete="tel" required />
                  </div>
                </section>

                <section className="space-y-4">
                  <h2 className="text-xl font-semibold" id="tipo">
                    {t("auth.register.userType")}
                  </h2>
                  <RadioGroup aria-labelledby="tipo" value={tipo} onValueChange={(v) => setTipo(v as "gym_owner" | "gym_member")}>
                    <div className="flex items-center space-x-2">
                      <RadioGroupItem value="gym_owner" id="gym_owner" />
                      <Label htmlFor="gym_owner">{t("auth.register.gymOwner")}</Label>
                    </div>
                    <div className="flex items-center space-x-2">
                      <RadioGroupItem value="gym_member" id="gym_member" />
                      <Label htmlFor="gym_member">{t("auth.register.gymMember")}</Label>
                    </div>
                  </RadioGroup>
                </section>

                {tipo === "gym_owner" && (
                  <section className="space-y-4">
                    <h2 className="text-xl font-semibold">{t("auth.register.gymInfo")}</h2>
                    <div className="grid gap-4 md:grid-cols-2">
                      <CampoTexto {...campo(g, setG, "name")} etiqueta={t("auth.register.gymName")} required minLength={3} />
                      <CampoTexto {...campo(g, setG, "address")} etiqueta={t("auth.register.gymAddress")} required minLength={5} />
                      <CampoTexto {...campo(g, setG, "phone")} etiqueta={t("auth.register.gymPhone")} type="tel" required />
                      <CampoTexto {...campo(g, setG, "opening_hours")} etiqueta={t("auth.register.gymHours")} placeholder={t("auth.register.gymHoursExample")} required />
                      <CampoNumero {...campo(g, setG, "capacity")} etiqueta={t("auth.register.gymCapacity")} min={1} step={1} />
                      <CampoTexto {...campo(g, setG, "social_media")} etiqueta={t("auth.register.gymSocial")} />
                      <Marcas titulo={t("auth.register.gymServices")} opciones={SERVICIOS.map((s) => [s, t(`auth.register.services.${s}`)])} valor={servicios} alCambiar={setServicios} />
                    </div>
                  </section>
                )}

                {tipo === "gym_member" && (
                  <section className="space-y-4">
                    <h2 className="text-xl font-semibold">{t("auth.register.memberInfo")}</h2>
                    <div className="grid gap-4 md:grid-cols-2">
                      <CampoOpcion
                        {...campo(m, setM, "gym_id")}
                        etiqueta={t("auth.register.selectGym")}
                        vacio={t("auth.register.selectGymPlaceholder")}
                        opciones={(gimnasios.data ?? []).map((x) => [x.id, x.name])}
                      />
                      <CampoTexto {...campo(m, setM, "membership_number")} etiqueta={t("auth.register.membershipNumber")} ayuda={t("auth.register.membershipNumberHelp")} />
                      <CampoTexto {...campo(m, setM, "birth_date")} etiqueta={t("auth.register.dateOfBirth")} type="date" required />
                      <CampoOpcion
                        {...campo(m, setM, "gender")}
                        valor={m.gender}
                        etiqueta={t("auth.register.gender")}
                        vacio={t("auth.register.selectGender")}
                        opciones={(["female", "male", "other"] as const).map((x) => [x, t(`auth.register.genders.${x}`)])}
                      />
                      <Marcas titulo={t("auth.register.trainingGoals")} opciones={METAS.map((x) => [x, t(`auth.register.goals.${x}`)])} valor={metas} alCambiar={setMetas} />
                      <Marcas
                        titulo={t("auth.register.activityPreferences")}
                        opciones={ACTIVIDADES.map((x) => [x, t(`auth.register.activities.${x}`)])}
                        valor={actividades}
                        alCambiar={setActividades}
                      />
                    </div>
                  </section>
                )}

                {error != null && (
                  <p role="alert" className="text-center text-sm font-medium text-red-600 dark:text-red-400">
                    {mensaje(error)}
                  </p>
                )}
                <Button type="submit" className="w-full" disabled={enviando || !tipo}>
                  {enviando ? t("common.saving") : t("auth.register.registerButton")}
                </Button>
              </form>
            </ProveedorErrores>
          </CardContent>
          <CardFooter className="flex justify-center">
            <p className="text-sm text-muted-foreground">
              {t("auth.register.haveAccount")}{" "}
              <Link href="/login" className="text-orange-600 hover:underline dark:text-orange-500">
                {t("common.signIn")}
              </Link>
            </p>
          </CardFooter>
        </Card>
      </main>
    </div>
  )
}
