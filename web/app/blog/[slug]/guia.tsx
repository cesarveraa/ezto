"use client"

import Link from "next/link"
import { CabeceraPublica } from "@/components/cabecera-publica"
import { useLanguage } from "@/lib/idioma"

export function Guia({ id }: { id: "post1" | "post2" | "post3" }) {
  const { t } = useLanguage()
  return (
    <div className="flex min-h-screen flex-col">
      <CabeceraPublica />
      <main className="container flex-1 px-4 py-12 md:py-20">
        <article className="mx-auto max-w-[65ch] space-y-5">
          <h1 className="text-balance text-3xl font-bold tracking-tighter md:text-4xl">{t(`blog.${id}.title`)}</h1>
          <p className="text-lg text-muted-foreground">{t(`blog.${id}.excerpt`)}</p>
          {(["p1", "p2", "p3", "p4"] as const).map((p) => (
            <p key={p} className="leading-7">
              {t(`blog.${id}.${p}`)}
            </p>
          ))}
          <Link href="/#blog" className="inline-block pt-4 text-orange-600 hover:underline dark:text-orange-500">
            {t("blog.back")}
          </Link>
        </article>
      </main>
    </div>
  )
}
