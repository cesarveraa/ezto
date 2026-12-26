"use client"

import { useQuery } from "@tanstack/react-query"
import { ConciergeBell, Dumbbell, UserCog, UserRound } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { CabeceraPublica } from "@/components/cabecera-publica"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { DEMO, pedir } from "@/lib/api"
import { inicioDe, useAuth } from "@/lib/auth-context"
import { useMensajeError } from "@/lib/datos"
import { useLanguage } from "@/lib/idioma"

type Ejemplo = { email: string; password: string; role: "owner" | "reception" | "trainer" | "member" }
const ICONOS = { owner: UserCog, reception: ConciergeBell, trainer: Dumbbell, member: UserRound }

export default function LoginPage() {
  const { t } = useLanguage()
  const router = useRouter()
  const { login, user } = useAuth()
  const mensaje = useMensajeError()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [entrando, setEntrando] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const ejemplos = useQuery({ queryKey: ["ejemplos"], queryFn: () => pedir<Ejemplo[]>("GET", "/auth/examples"), staleTime: Infinity })

  useEffect(() => {
    if (user) router.replace(inicioDe(user))
  }, [user, router])

  const entrar = async (correo: string, clave: string) => {
    setEntrando(true)
    setError(null)
    try {
      await login(correo, clave)
    } catch (e) {
      setError(e)
      setEntrando(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-gray-100 dark:bg-gray-900">
      <CabeceraPublica entrar={false} />
      <main className="flex flex-1 items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle className="text-2xl font-bold">
              <h1>{t("auth.login.title")}</h1>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault()
                entrar(email, password)
              }}
            >
              <div className="space-y-2">
                <Label htmlFor="email">{t("auth.login.emailLabel")}</Label>
                <Input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">{t("auth.login.passwordLabel")}</Label>
                <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>
              {error != null && (
                <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                  {mensaje(error)}
                </p>
              )}
              <Button type="submit" className="w-full" disabled={entrando}>
                {entrando ? t("auth.login.entering") : t("auth.login.loginButton")}
              </Button>
            </form>

            {DEMO && ejemplos.isPending && <p className="mt-6 border-t pt-4 text-sm text-muted-foreground">{t("auth.login.starting")}</p>}
            {ejemplos.data && ejemplos.data.length > 0 && (
              <div className="mt-6 border-t pt-4">
                <h2 className="text-sm font-semibold">{t("auth.login.examples")}</h2>
                <p className="mb-3 text-sm text-muted-foreground">{t("auth.login.examplesDetail")}</p>
                <div className="grid grid-cols-2 gap-2">
                  {ejemplos.data.map((c) => {
                    const Icono = ICONOS[c.role]
                    return (
                      <Button key={c.email} variant="outline" className="h-auto min-h-10 justify-start whitespace-normal px-3 text-left leading-tight" disabled={entrando} onClick={() => entrar(c.email, c.password)}>
                        <Icono className="mr-2 h-4 w-4 shrink-0 text-orange-500" aria-hidden />
                        <span>{t(`audience.${c.role}.name`)}</span>
                      </Button>
                    )
                  })}
                </div>
              </div>
            )}
          </CardContent>
          <CardFooter className="flex flex-col gap-2 text-center text-sm">
            <p>
              {t("auth.login.noAccount")}{" "}
              <Link href="/register" className="text-orange-600 hover:underline dark:text-orange-500">
                {t("auth.login.signUp")}
              </Link>
            </p>
            <p className="text-muted-foreground">{t("auth.login.forgot")}</p>
          </CardFooter>
        </Card>
      </main>
    </div>
  )
}
