// La demostración no tiene un servidor aparte: aquí corre el mismo código de Python de `servicios/`,
// dentro del navegador, con Pyodide y SQLite. Los datos quedan guardados en este equipo hasta el día siguiente.
const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/"

const PUENTE = `
import hashlib, hmac, json, os, sys
import anyio.to_thread

# Este Python no trae scrypt. Aquí las cuentas no salen del navegador de quien prueba, así que alcanza con esto.
def _scrypt(clave, *, salt, **_):
    v = salt
    for _ in range(4000):
        v = hmac.digest(clave, v, "sha256")
    return v
if not hasattr(hashlib, "scrypt"):
    hashlib.scrypt = _scrypt

# En el navegador no hay hilos: lo que FastAPI mandaría a un hilo se corre ahí mismo.
async def _aqui(funcion, *args, **_):
    return funcion(*args)
anyio.to_thread.run_sync = _aqui

sys.path.insert(0, "/servidor")
os.environ.update(EJEMPLOS="1", CARPETA_DATOS="/datos")
from ezto.servicio import crear_app
app = crear_app()

async def atender(metodo, ruta, cabeceras, cuerpo):
    camino, _, consulta = ruta.partition("?")
    pedido = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": metodo, "scheme": "http",
              "path": camino, "raw_path": camino.encode(), "query_string": consulta.encode(), "root_path": "",
              "headers": [(k.encode(), v.encode()) for k, v in json.loads(cabeceras).items()],
              "client": ("127.0.0.1", 0), "server": ("demo", 80)}
    respuesta = {"estado": 500, "tipo": "", "texto": b""}
    async def recibir():
        return {"type": "http.request", "body": (cuerpo or "").encode(), "more_body": False}
    async def enviar(m):
        if m["type"] == "http.response.start":
            respuesta["estado"] = m["status"]
            respuesta["tipo"] = dict(m["headers"]).get(b"content-type", b"").decode()
        else:
            respuesta["texto"] += m.get("body", b"")
    await app(pedido, recibir, enviar)
    return json.dumps(respuesta | {"texto": respuesta["texto"].decode()})
atender
`

let py
const guardar = (cargar) => new Promise((listo, mal) => py.FS.syncfs(cargar, (e) => (e ? mal(e) : listo())))

function vaciar() {
  for (const n of py.FS.readdir("/datos")) if (n !== "." && n !== "..") py.FS.unlink(`/datos/${n}`)
}

async function arrancar() {
  const [{ loadPyodide }, servidor] = await Promise.all([import(`${PYODIDE}pyodide.mjs`), fetch(new URL("servidor.json", self.location.href)).then((r) => r.json())])
  py = await loadPyodide({ indexURL: PYODIDE, packages: ["fastapi", "sqlalchemy", "micropip", "tzdata"] })
  await py.pyimport("micropip").install("pyjwt==2.15.1")
  for (const [ruta, texto] of Object.entries(servidor.archivos)) {
    const destino = `/servidor/${ruta}`
    py.FS.mkdirTree(destino.slice(0, destino.lastIndexOf("/")))
    py.FS.writeFile(destino, texto)
  }
  py.FS.mkdirTree("/datos")
  py.FS.mount(py.FS.filesystems.IDBFS, {}, "/datos")
  await guardar(true)
  // Los datos de ejemplo giran alrededor de hoy: con otro día u otra versión se vuelven a crear.
  const marca = `${servidor.version} ${new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date())}`
  const anterior = py.FS.analyzePath("/datos/marca").exists ? py.FS.readFile("/datos/marca", { encoding: "utf8" }) : ""
  if (anterior !== marca) vaciar()
  const atender = await py.runPythonAsync(PUENTE)
  py.FS.writeFile("/datos/marca", marca)
  await guardar(false)
  return atender
}

let servidor = arrancar()
let turno = Promise.resolve()

self.onmessage = ({ data: { id, pedido, reiniciar } }) => {
  // De a uno: SQLite y Python comparten este único hilo.
  turno = turno.then(async () => {
    try {
      const atender = await servidor
      if (reiniciar) {
        vaciar()
        await guardar(false)
        return self.postMessage({ id })
      }
      const r = JSON.parse(await atender(pedido.metodo, pedido.ruta, JSON.stringify(pedido.cabeceras), pedido.cuerpo ?? ""))
      self.postMessage({ id, respuesta: r })
      if (pedido.metodo !== "GET") await guardar(false)
    } catch (e) {
      console.error(e)
      self.postMessage({ id, respuesta: { estado: 503, tipo: "", texto: "" } })
    }
  })
}
