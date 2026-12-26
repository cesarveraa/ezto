// Junta el código de Python en un archivo que el navegador pueda leer. Lo usa `npm run demo`.
import { createHash } from "node:crypto"
import { readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

const carpeta = join(import.meta.dirname, "..", "servicios")
const archivos = Object.fromEntries(
  readdirSync(join(carpeta, "ezto"), { recursive: true })
    .filter((a) => a.endsWith(".py"))
    .sort()
    .map((a) => [`ezto/${a.replaceAll("\\", "/")}`, readFileSync(join(carpeta, "ezto", a), "utf8")]),
)
const version = createHash("sha256").update(JSON.stringify(archivos)).digest("hex").slice(0, 12)
writeFileSync(join(import.meta.dirname, "public", "demo", "servidor.json"), JSON.stringify({ version, archivos }))
console.log(`${Object.keys(archivos).length} archivos de Python, versión ${version}`)
