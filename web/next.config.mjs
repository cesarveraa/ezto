import { PHASE_DEVELOPMENT_SERVER } from "next/constants.js"

// La web se publica como archivos estáticos: no necesita un servidor de Node.
export default function configurar(fase) {
  const base = { basePath: process.env.NEXT_PUBLIC_BASE || "", trailingSlash: true, images: { unoptimized: true } }
  if (fase !== PHASE_DEVELOPMENT_SERVER) return { ...base, output: "export" }
  // Al desarrollar, /api va al servidor de Python que corre en este equipo.
  const api = process.env.API_DESARROLLO || "http://127.0.0.1:8000"
  return { ...base, skipTrailingSlashRedirect: true, rewrites: async () => [{ source: "/api/:ruta*", destination: `${api}/:ruta*` }] }
}
