// Sirve la web compilada y pasa /api al servidor, como hace Caddy en Docker. Para probar sin Docker.
// node pruebas/servir.mjs [puerto] [dirección de la API]
import { createServer, request } from "node:http"
import { readFile } from "node:fs/promises"
import { extname, join, normalize } from "node:path"

const [puerto = "4000", api = "http://127.0.0.1:8000"] = process.argv.slice(2)
const BASE = process.env.NEXT_PUBLIC_BASE ?? ""
const CARPETA = join(import.meta.dirname, "..", "out")
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2", ".wasm": "application/wasm", ".txt": "text/plain" }

createServer(async (pedido, respuesta) => {
  const ruta = new URL(pedido.url, "http://x").pathname.replace(BASE, "")
  if (ruta.startsWith("/api/")) {
    const paso = request(api + pedido.url.slice(4), { method: pedido.method, headers: pedido.headers }, (r) => {
      respuesta.writeHead(r.statusCode, r.headers)
      r.pipe(respuesta)
    })
    paso.on("error", () => respuesta.writeHead(502).end())
    pedido.pipe(paso)
    return
  }
  const archivo = normalize(decodeURIComponent(ruta))
  for (const [intento, estado] of [[archivo, 200], [join(archivo, "index.html"), 200], ["404.html", 404]]) {
    try {
      const datos = await readFile(join(CARPETA, intento))
      respuesta.writeHead(estado, { "content-type": TIPOS[extname(intento)] ?? "application/octet-stream" }).end(datos)
      return
    } catch {}
  }
  respuesta.writeHead(404).end()
}).listen(Number(puerto), () => console.log(`http://localhost:${puerto}${BASE}/`))
