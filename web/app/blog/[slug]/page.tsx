import { Guia } from "./guia"

const GUIAS = ["post1", "post2", "post3"] as const

export const dynamicParams = false
export const generateStaticParams = () => GUIAS.map((slug) => ({ slug }))

export default async function Page({ params }: { params: Promise<{ slug: (typeof GUIAS)[number] }> }) {
  return <Guia id={(await params).slug} />
}
