"use client"

import { CampoTexto, ProveedorErrores, useCampos } from "@/components/formulario"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ErrorApi, guardarSesion, leerSesion, pedir, type Sesion, type Usuario } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import { useAccion } from "@/lib/datos"
import { useLanguage } from "@/lib/idioma"

const errores = (e: unknown) => (e instanceof ErrorApi ? e.campos : {})

export default function ProfilePage() {
  const { t } = useLanguage()
  const { user } = useAuth()
  const perfil = useCampos({ full_name: user?.full_name ?? "", phone: user?.phone ?? "" })
  const clave = useCampos({ current: "", new: "" })
  const guardar = useAccion(async () => {
    const nuevo = await pedir<Usuario>("PATCH", "/auth/me", perfil.datos)
    const s = leerSesion()
    if (s) guardarSesion({ ...s, user: nuevo })
  }, t("client.profile.saved"))
  const cambiar = useAccion(async () => {
    // Cambiar la clave cierra las otras sesiones; esta sigue con el código nuevo.
    guardarSesion(await pedir<Sesion>("POST", "/auth/password", clave.datos))
    clave.setDatos({ current: "", new: "" })
  }, t("client.profile.changed"))
  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-bold tracking-tight">{t("common.profile")}</h1>
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>{t("client.profile.personalInfo")}</CardTitle>
        </CardHeader>
        <CardContent>
          <ProveedorErrores value={errores(guardar.error)}>
            <form
              className="grid gap-4 sm:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault()
                guardar.mutate()
              }}
            >
              <CampoTexto {...perfil.campo("full_name")} etiqueta={t("auth.register.fullName")} autoComplete="name" required minLength={3} />
              <CampoTexto {...perfil.campo("phone")} etiqueta={t("auth.register.phone")} type="tel" autoComplete="tel" required />
              <CampoTexto nombre="email" valor={user?.email ?? ""} alCambiar={() => {}} readOnly etiqueta={t("auth.register.email")} ayuda={t("client.profile.emailHelp")} className="sm:col-span-2 [&_input]:bg-muted" />
              <div>
                <Button type="submit" disabled={guardar.isPending}>
                  {guardar.isPending ? t("common.saving") : t("common.save")}
                </Button>
              </div>
            </form>
          </ProveedorErrores>
        </CardContent>
      </Card>
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>{t("client.profile.password")}</CardTitle>
        </CardHeader>
        <CardContent>
          <ProveedorErrores value={errores(cambiar.error)}>
            <form
              className="grid gap-4 sm:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault()
                cambiar.mutate()
              }}
            >
              <input type="hidden" name="username" autoComplete="username" value={user?.email ?? ""} readOnly />
              <CampoTexto {...clave.campo("current")} etiqueta={t("client.profile.current")} type="password" autoComplete="current-password" required />
              <CampoTexto {...clave.campo("new")} etiqueta={t("client.profile.new")} ayuda={t("auth.register.passwordHelp")} type="password" autoComplete="new-password" required minLength={8} />
              <div>
                <Button type="submit" variant="outline" disabled={cambiar.isPending}>
                  {t("client.profile.change")}
                </Button>
              </div>
            </form>
          </ProveedorErrores>
        </CardContent>
      </Card>
    </div>
  )
}
