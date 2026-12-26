import type { Respuesta } from "@/lib/api"

/** La demostración: el servidor corre en un trabajador del navegador (`public/demo/trabajador.js`). */

type Pedido = { metodo: string; ruta: string; cabeceras: Record<string, string>; cuerpo?: string }

let trabajador: Worker | null = null
let ultimo = 0
const esperando = new Map<number, (r: Respuesta) => void>()

function enviar(mensaje: { pedido?: Pedido; reiniciar?: boolean }): Promise<Respuesta> {
  if (!trabajador) {
    trabajador = new Worker(`${process.env.NEXT_PUBLIC_BASE || ""}/demo/trabajador.js`, { type: "module" })
    trabajador.onmessage = ({ data }: MessageEvent<{ id: number; respuesta: Respuesta }>) => {
      esperando.get(data.id)?.(data.respuesta)
      esperando.delete(data.id)
    }
  }
  const id = ++ultimo
  return new Promise((listo) => {
    esperando.set(id, listo)
    trabajador!.postMessage({ id, ...mensaje })
  })
}

export const responderDemo = (pedido: Pedido) => enviar({ pedido })

export async function reiniciarDemo() {
  await enviar({ reiniciar: true })
  localStorage.removeItem("ezto-sesion")
  window.location.href = `${process.env.NEXT_PUBLIC_BASE || ""}/login/`
}
