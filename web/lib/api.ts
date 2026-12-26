import { responderDemo } from "@/lib/demo"

/** Un pedido a la API: guarda la sesión, la renueva sola y convierte los errores en `ErrorApi`. */

export const DEMO = process.env.NEXT_PUBLIC_DEMO === "1"
export const RAIZ = process.env.NEXT_PUBLIC_BASE || ""

export type Usuario = {
  user_id: string
  email: string
  full_name: string
  phone: string
  role: "gym_owner" | "gym_employee" | "gym_member"
  level: 0 | 1 | 2 | 3
  member_id: string | null
  gym_id: string
  gym_name: string
}
export type Sesion = { token: string; refresh: string; user: Usuario }

export class ErrorApi extends Error {
  constructor(
    public estado: number,
    public code: string,
    mensaje: string,
    public campos: Record<string, string> = {},
  ) {
    super(mensaje)
  }
}

const CLAVE = "ezto-sesion"
let sesion: Sesion | null | undefined
const oyentes = new Set<(s: Sesion | null) => void>()

export function leerSesion(): Sesion | null {
  if (sesion === undefined) {
    try {
      sesion = JSON.parse(localStorage.getItem(CLAVE) || "null") as Sesion | null
    } catch {
      sesion = null
    }
  }
  return sesion
}

export function guardarSesion(nueva: Sesion | null) {
  sesion = nueva
  if (nueva) localStorage.setItem(CLAVE, JSON.stringify(nueva))
  else localStorage.removeItem(CLAVE)
  oyentes.forEach((f) => f(nueva))
}

export function alCambiarSesion(f: (s: Sesion | null) => void) {
  // Si se cierra la sesión en otra pestaña, en esta también.
  const otra = (e: StorageEvent) => {
    if (e.key !== CLAVE) return
    sesion = undefined
    f(leerSesion())
  }
  oyentes.add(f)
  window.addEventListener("storage", otra)
  return () => {
    oyentes.delete(f)
    window.removeEventListener("storage", otra)
  }
}

export type Respuesta = { estado: number; tipo: string; texto: string }

async function enviar(metodo: string, ruta: string, cuerpo?: unknown): Promise<Respuesta> {
  const cabeceras: Record<string, string> = {}
  const token = leerSesion()?.token
  if (token) cabeceras.authorization = `Bearer ${token}`
  if (cuerpo !== undefined) cabeceras["content-type"] = "application/json"
  const texto = cuerpo === undefined ? undefined : JSON.stringify(cuerpo)
  if (DEMO) return responderDemo({ metodo, ruta, cabeceras, cuerpo: texto })
  try {
    const r = await fetch(`${RAIZ}/api${ruta}`, { method: metodo, headers: cabeceras, body: texto, cache: "no-store" })
    return { estado: r.status, tipo: r.headers.get("content-type") || "", texto: await r.text() }
  } catch {
    throw new ErrorApi(0, "offline", "No hay conexión con el servidor.")
  }
}

let renovando: Promise<boolean> | null = null

/** Pide un token nuevo. Si varias pantallas lo necesitan a la vez, se pide una sola vez. */
function renovar(): Promise<boolean> {
  renovando ??= (async () => {
    const actual = leerSesion()
    if (!actual) return false
    const r = await enviar("POST", "/auth/refresh", { refresh: actual.refresh })
    if (r.estado === 200) {
      guardarSesion({ ...actual, ...JSON.parse(r.texto) })
      return true
    }
    if (r.estado === 401) guardarSesion(null)
    return false
  })().finally(() => {
    renovando = null
  })
  return renovando
}

async function pedirTexto(metodo: string, ruta: string, cuerpo?: unknown): Promise<Respuesta> {
  let r = await enviar(metodo, ruta, cuerpo)
  if (r.estado === 401 && leerSesion() && !ruta.startsWith("/auth/login") && (await renovar())) {
    r = await enviar(metodo, ruta, cuerpo)
  }
  if (r.estado < 400) return r
  let e: { code?: string; detail?: string; fields?: Record<string, string> } = {}
  try {
    e = JSON.parse(r.texto)
  } catch {
    // La puerta de entrada responde sin JSON cuando un servicio está caído.
  }
  throw new ErrorApi(r.estado, e.code || "service_unavailable", e.detail || "El servidor no responde.", e.fields)
}

export async function pedir<T = unknown>(metodo: string, ruta: string, cuerpo?: unknown): Promise<T> {
  const r = await pedirTexto(metodo, ruta, cuerpo)
  return (r.texto ? JSON.parse(r.texto) : null) as T
}

export async function descargar(ruta: string, nombre: string) {
  const r = await pedirTexto("GET", ruta)
  const enlace = document.createElement("a")
  enlace.href = URL.createObjectURL(new Blob([r.texto.startsWith("\ufeff") ? r.texto : "\ufeff" + r.texto], { type: r.tipo }))
  enlace.download = nombre
  enlace.click()
  setTimeout(() => URL.revokeObjectURL(enlace.href), 10_000)
}
