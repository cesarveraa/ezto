"use client"

import { Phone } from "lucide-react"
import { Estado } from "@/components/tabla"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { useDatos } from "@/lib/datos"
import { useLanguage } from "@/lib/idioma"
import type { Gimnasio } from "@/lib/tipos"

export default function SupportPage() {
  const { t } = useLanguage()
  const gym = useDatos<Gimnasio>("/gym")
  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-bold tracking-tight">{t("client.support")}</h1>
      <Estado consulta={gym}>
        {(g) => (
          <Card className="max-w-2xl">
            <CardHeader>
              <CardTitle>{g.name}</CardTitle>
              <CardDescription>{t("client.supportDetail")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <dl className="grid gap-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="font-medium">{t("client.hours")}</dt>
                  <dd className="text-muted-foreground">{g.opening_hours}</dd>
                </div>
                <div>
                  <dt className="font-medium">{t("client.address")}</dt>
                  <dd className="text-muted-foreground">{g.address}</dd>
                </div>
                {g.services_offered.length > 0 && (
                  <div>
                    <dt className="font-medium">{t("client.services")}</dt>
                    <dd className="text-muted-foreground">{g.services_offered.map((s) => t(`auth.register.services.${s}`)).join(", ")}</dd>
                  </div>
                )}
                {g.social_media && (
                  <div>
                    <dt className="font-medium">{t("auth.register.gymSocial")}</dt>
                    <dd className="break-words text-muted-foreground">{g.social_media}</dd>
                  </div>
                )}
              </dl>
              <Button asChild>
                <a href={`tel:${g.phone.replace(/\s/g, "")}`}>
                  <Phone className="mr-2 h-4 w-4" aria-hidden />
                  {t("client.call")}: {g.phone}
                </a>
              </Button>
            </CardContent>
          </Card>
        )}
      </Estado>
    </div>
  )
}
