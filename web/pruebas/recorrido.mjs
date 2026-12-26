// Recorre EzTo en un navegador de verdad, una vez por cada tipo de cuenta, con los datos de ejemplo.
// node pruebas/recorrido.mjs [dirección]      (necesita Chrome)
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { chromium } from "playwright-core"

const BASE = (process.argv[2] ?? "http://localhost:4000").replace(/\/$/, "")
const SUFIJO = Date.now().toString(36).slice(-5)
const navegador = await chromium.launch({ channel: "chrome" })
const problemas = []

async function abrir(cuenta) {
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true, locale: "es-BO" })
  const p = await contexto.newPage()
  p.setDefaultTimeout(process.env.CI ? 60_000 : 20_000)
  p.on("pageerror", (e) => problemas.push(`${cuenta ?? "visita"}: ${e.message}`))
  if (cuenta) {
    await p.goto(`${BASE}/login/`)
    // En la demostración, el servidor de Python tarda en arrancar la primera vez.
    await p.getByRole("button", { name: cuenta }).click({ timeout: 90_000 })
    await p.waitForURL(/\/(dashboard|client)\/?$/)
  }
  return p
}
const ir = async (p, ruta, titulo) => {
  await p.goto(`${BASE}${ruta}`)
  await p.getByRole("heading", { level: 1, name: titulo }).waitFor({ timeout: 60_000 })
}
const aviso = (p, texto) => p.locator("[data-sonner-toast]").filter({ hasText: texto }).first().waitFor()
const elegir = async (p, campo, opcion) => {
  await p.getByRole("combobox", { name: campo, exact: true }).click()
  await p.getByRole("option", { name: opcion }).first().click()
}
const miembro = async (p, campo, nombre) => {
  await p.getByRole("combobox", { name: campo }).click()
  await p.getByPlaceholder("Buscar miembros…").last().fill(nombre)
  await p.getByRole("option", { name: nombre }).first().click()
}
const accion = async (p, fila, nombre) => {
  await p.getByRole("row", { name: fila }).first().getByRole("button", { name: /Acciones/ }).click()
  await p.getByRole("menuitem", { name: nombre }).click()
}

const recorridos = {
  async "dueño: miembro nuevo, saldo, plan, tienda y reporte"() {
    const p = await abrir("Dueño o gerente")
    await p.getByText("Visitas por día").waitFor({ timeout: 60_000 })
    const nombre = `Prueba ${SUFIJO}`

    await ir(p, "/dashboard/members/", "Miembros")
    await p.getByRole("button", { name: "Agregar miembro" }).click()
    await p.getByLabel("Nombre completo").fill(nombre)
    await p.getByLabel("Correo electrónico").fill(`prueba-${SUFIJO}@example.com`)
    await p.getByRole("button", { name: "Guardar miembro" }).click()
    await aviso(p, "Miembro agregado")

    await p.getByPlaceholder("Buscar miembros…").fill(nombre.toUpperCase())
    await accion(p, nombre, "Cargar saldo")
    await p.getByLabel("Monto en Bs").fill("300")
    await p.getByRole("button", { name: "Cargar saldo" }).click()
    await aviso(p, "Ahora tiene Bs 300,00")

    await accion(p, nombre, "Vender un plan")
    await elegir(p, "Plan", /^Mensual/)
    await p.getByRole("dialog").getByText("Bs 200,00").waitFor() // 250 menos el 20 % de los nuevos
    await elegir(p, "Cómo paga", "Saldo")
    await p.getByRole("button", { name: "Vender", exact: true }).click()
    await aviso(p, `Plan vendido a ${nombre}`)
    await p.getByRole("row", { name: nombre }).getByText("Bs 100,00").waitFor()

    await ir(p, "/dashboard/store/", "Tienda")
    await p.getByRole("button", { name: "Nueva venta" }).click()
    await p.getByRole("option", { name: /Agua sin gas/ }).click()
    await p.getByRole("button", { name: /Uno más de Agua/ }).click()
    await miembro(p, "Cliente", nombre)
    await elegir(p, "Cómo paga", "Saldo")
    await p.getByRole("button", { name: "Cobrar Bs 12,00" }).click()
    await aviso(p, "Le quedan Bs 88,00")
    await p.getByRole("tab", { name: "Ventas" }).click()
    await accion(p, nombre, "Devolver venta")
    await p.getByRole("alertdialog").getByRole("button", { name: "Devolver venta" }).click()
    await aviso(p, "Venta devuelta")

    await p.getByRole("tab", { name: "Productos" }).click()
    await p.getByRole("button", { name: "Agregar producto" }).click()
    await p.getByLabel("Nombre", { exact: true }).fill(`Producto ${SUFIJO}`)
    await p.getByLabel("Código interno").fill(`P-${SUFIJO}`)
    await elegir(p, "Proveedor", /.+/)
    await p.getByLabel("Compra en Bs").fill("20")
    await p.getByLabel("Venta en Bs").fill("10")
    await p.getByRole("button", { name: "Guardar producto" }).click()
    await p.getByRole("alert").getByText("mayor al de compra").waitFor() // la ventana sigue abierta y dice qué revisar
    await p.getByLabel("Venta en Bs").fill("35")
    await p.getByLabel("Foto (opcional)").setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==", "base64") })
    await p.getByRole("dialog").locator('img[src^="data:image/jpeg"]').waitFor()
    await p.getByRole("button", { name: "Guardar producto" }).click()
    await aviso(p, "Producto agregado")
    await accion(p, `Producto ${SUFIJO}`, "Mover existencias")
    await p.getByLabel("Cantidad").fill("7")
    await p.getByRole("button", { name: "Registrar", exact: true }).click()
    await aviso(p, "Quedan 7")

    await ir(p, "/dashboard/reports/", "Reportes")
    const [archivo] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: "Descargar CSV" }).click()])
    const csv = await readFile(await archivo.path(), "utf8")
    assert.match(csv, /^\ufeffFecha,Miembro/)
    assert.ok(csv.includes(nombre))
  },

  async "dueño: clases, eventos, promociones, personal y planes"() {
    const p = await abrir("Dueño o gerente")
    await ir(p, "/dashboard/classes/", "Clases")
    await p.getByRole("button", { name: "Agregar clase" }).click()
    await p.getByLabel("Nombre de la clase").fill(`Clase ${SUFIJO}`)
    await p.getByLabel("Instructor").fill("Andrea Lima")
    await p.getByLabel("Descripción").fill("Una clase de prueba")
    await p.getByRole("button", { name: "Agregar sesión" }).click()
    await p.getByRole("combobox", { name: "Día" }).nth(1).click()
    await p.getByRole("option", { name: "Domingo" }).click()
    await p.getByRole("button", { name: "Guardar clase" }).click()
    await aviso(p, "Clase agregada")

    await p.getByRole("tab", { name: "Semana" }).click()
    await p.getByRole("button", { name: "Semana siguiente" }).click()
    await p.getByRole("button", { name: new RegExp(`Clase ${SUFIJO}`) }).first().click()
    await miembro(p, "Anotar a un miembro", "Camila Flores")
    await p.getByRole("button", { name: "Anotar", exact: true }).click()
    await aviso(p, "Lugar reservado")
    await p.getByRole("dialog").getByRole("listitem").getByText("Camila Flores").waitFor()
    await p.keyboard.press("Escape")

    await p.getByRole("tab", { name: "Eventos" }).click()
    await p.getByRole("button", { name: "Agregar evento" }).click()
    await p.getByLabel("Nombre del evento").fill(`Evento ${SUFIJO}`)
    await p.getByLabel("Organiza").fill("El gimnasio")
    await p.getByLabel("Descripción").fill("Un evento de prueba")
    await p.getByRole("button", { name: "Guardar evento" }).click()
    await aviso(p, "Evento agregado")
    await accion(p, `Evento ${SUFIJO}`, "Eliminar")
    await p.getByRole("alertdialog").getByRole("button", { name: "Eliminar" }).click()
    await aviso(p, "Evento eliminado")
    await p.getByRole("tab", { name: "Clases" }).click()
    const quitar = () => accion(p, `Clase ${SUFIJO}`, "Eliminar").then(() => p.getByRole("alertdialog").getByRole("button", { name: "Eliminar" }).click())
    await quitar()
    await aviso(p, "Tiene reservas") // hay que cancelarla primero, y eso libera los lugares
    await accion(p, `Clase ${SUFIJO}`, "Editar")
    await p.getByRole("switch", { name: "Se está dando" }).click()
    await p.getByRole("button", { name: "Guardar clase" }).click()
    await aviso(p, "Reservas canceladas por el cambio: 1")
    await quitar()
    await aviso(p, "Clase eliminada")

    await ir(p, "/dashboard/promotions/", "Promociones")
    await p.getByRole("button", { name: "Agregar promoción" }).click()
    await p.getByLabel("Nombre").fill(`Promo ${SUFIJO}`)
    await p.getByLabel("Descripción").fill("Una promoción de prueba")
    await p.getByRole("switch", { name: "Aplicar sola" }).click()
    await p.getByLabel("Código").fill(`p-${SUFIJO}`)
    await p.getByRole("button", { name: "Guardar promoción" }).click()
    await aviso(p, "Promoción agregada")

    await ir(p, "/dashboard/staff/", "Entrenadores y personal")
    await p.getByRole("button", { name: "Agregar personal" }).click()
    await p.getByLabel("Nombre completo").fill(`Persona ${SUFIJO}`)
    await p.getByLabel("Horario").fill("Lunes a viernes")
    await p.getByRole("button", { name: "Guardar", exact: true }).click()
    await aviso(p, "Persona agregada")

    await ir(p, "/dashboard/gym-settings/", "Configuración del gimnasio")
    await p.getByLabel("Redes sociales (opcional)").fill("@gimnasioaltura")
    await p.getByRole("button", { name: "Guardar cambios" }).click()
    await aviso(p, "Datos guardados")
    await p.getByRole("tab", { name: "Membresías" }).click()
    await p.getByRole("button", { name: "Agregar plan" }).click()
    await p.getByLabel("Nombre del plan").fill(`Plan ${SUFIJO}`)
    await p.getByLabel("Descripción").fill("Un plan de prueba")
    await p.getByLabel("Precio en Bs").fill("99.90")
    await p.getByLabel("Qué incluye, uno por línea").fill("Pesas\nCardio")
    await p.getByRole("button", { name: "Guardar plan" }).click()
    await aviso(p, "Plan agregado")
    await accion(p, `Plan ${SUFIJO}`, "Eliminar")
    await p.getByRole("alertdialog").getByRole("button", { name: "Eliminar" }).click()
    await aviso(p, "Plan eliminado")
  },

  async "recepción: puerta, cobros y sus límites"() {
    const p = await abrir("Recepción")
    await p.getByRole("button", { name: "Más" }).click()
    assert.equal(await p.getByRole("menuitem", { name: "Reportes" }).count(), 0)
    await p.keyboard.press("Escape")

    await ir(p, "/dashboard/access-control/", "Control de acceso")
    await p.getByLabel("Tarjeta", { exact: true }).fill("00FFEE1122")
    await p.keyboard.press("Enter")
    await p.locator("[aria-live=assertive]").getByText("Tarjeta desconocida").waitFor()
    await p.getByLabel("Tarjeta", { exact: true }).fill("04A1B2C3D4E5F6")
    await p.keyboard.press("Enter")
    await p.getByText(/(Entrada|Salida) de Camila Flores/).waitFor()
    await p.getByRole("tab", { name: /Alertas/ }).click()
    await p.getByRole("button", { name: "Marcar revisada" }).first().click()
    await aviso(p, "Alerta revisada")

    await ir(p, "/dashboard/members/", "Miembros")
    await accion(p, "Camila Flores", "Vincular tarjeta")
    await p.getByText("Sirve hasta las").waitFor()
    await p.getByRole("button", { name: "Cancelar" }).click()

    // Alguien pide un plan para pagarlo después y luego se cobra.
    await ir(p, "/dashboard/payments/", "Pagos")
    await p.getByRole("button", { name: "Vender un plan" }).click()
    await miembro(p, "Miembro", "Rocío Marca")
    await elegir(p, "Plan", /^Trimestral/)
    await p.getByRole("switch", { name: "Pagará después" }).click()
    await p.getByRole("dialog").getByText("Total").waitFor()
    await p.getByRole("button", { name: "Vender", exact: true }).click()
    await aviso(p, "Quedó pendiente de cobro")
    await accion(p, /Rocío Marca.*Pendiente/, "Registrar el cobro")
    await p.getByRole("button", { name: "Registrar cobro" }).click()
    await aviso(p, "Pago completado")
  },

  async "entrenador: solo ve lo suyo"() {
    const p = await abrir("Entrenador")
    await p.getByText("Visitas por día").waitFor({ timeout: 60_000 })
    assert.equal(await p.getByText("Ingresos").count(), 0)
    await p.goto(`${BASE}/dashboard/payments/`)
    await p.waitForURL(/\/dashboard\/?$/)
    await ir(p, "/dashboard/members/", "Miembros")
    await p.getByRole("cell", { name: "Camila Flores EZ-1001", exact: true }).waitFor()
    assert.equal(await p.getByRole("columnheader", { name: "Saldo" }).count(), 0)
    await ir(p, "/dashboard/classes/", "Clases")
    await p.getByRole("cell", { name: /Yoga/ }).waitFor()
    assert.equal(await p.getByRole("button", { name: "Agregar clase" }).count(), 0)
  },

  async "miembro: reserva, evento, plan y perfil"() {
    const p = await abrir("Miembro")
    await p.getByRole("heading", { name: "¡Hola, Camila!" }).waitFor()
    await ir(p, "/client/schedule/", "Horario")
    // El primer día con lugar, empezando por mañana.
    for (const dia of (await p.locator("button[aria-pressed]").all()).slice(1)) {
      await dia.click()
      if (await p.getByRole("button", { name: "Reservar", exact: true }).count()) break
    }
    await p.getByRole("button", { name: "Reservar", exact: true }).first().click()
    await aviso(p, "Lugar reservado")
    await p.getByRole("button", { name: "Cancelar reserva" }).first().click()
    await p.getByRole("alertdialog").getByRole("button", { name: "Cancelar reserva" }).click()
    await aviso(p, "Reserva cancelada")

    const evento = p.locator("div.rounded-lg").filter({ hasText: "Competencia interna" }).last()
    await evento.getByRole("button", { name: /Inscribirme por/ }).click()
    await p.getByRole("alertdialog").getByRole("button", { name: "Inscribirme" }).click()
    await aviso(p, "Lugar reservado")
    await evento.getByRole("button", { name: "Cancelar reserva" }).click()
    await p.getByText("Se te devuelven Bs 40,00").waitFor()
    await p.getByRole("alertdialog").getByRole("button", { name: "Cancelar reserva" }).click()
    await aviso(p, "Reserva cancelada")

    await ir(p, "/client/payments/", "Pagos")
    await p.getByRole("button", { name: "Elegir: Mensual" }).click()
    await p.getByRole("radio", { name: "En recepción" }).click()
    await p.getByRole("dialog").getByText("Total").waitFor()
    await p.getByRole("button", { name: "Confirmar" }).click()
    await aviso(p, "paga en recepción")
    await p.getByRole("button", { name: "Ya no lo quiero" }).click()
    await aviso(p, "Pago anulado")

    await ir(p, "/client/profile/", "Mi perfil")
    await p.getByLabel("Teléfono").fill("70000002")
    await p.getByRole("button", { name: "Guardar cambios" }).click()
    await aviso(p, "Perfil guardado")
    await p.goto(`${BASE}/dashboard/`)
    await p.waitForURL(/\/client\/?$/)
  },

  async "alguien nuevo: crea su gimnasio y lo ve en inglés"() {
    const p = await abrir()
    await p.goto(`${BASE}/register/`)
    await p.getByLabel("Nombre completo").fill("Persona Nueva")
    await p.getByLabel("Correo electrónico").fill(`nueva-${SUFIJO}@example.com`)
    await p.getByLabel("Contraseña", { exact: true }).fill("una-clave-larga")
    await p.getByLabel("Confirmar contraseña").fill("otra-clave")
    await p.getByLabel("Teléfono", { exact: true }).fill("70011223")
    await p.getByRole("radio", { name: "Dueño de gimnasio" }).click()
    await p.getByLabel("Nombre del gimnasio").fill(`Gimnasio ${SUFIJO}`)
    await p.getByLabel("Dirección").fill("Avenida Siempre Viva 742")
    await p.getByLabel("Teléfono del gimnasio").fill("22112233")
    await p.getByLabel("Horario de atención").fill("Todos los días")
    await p.getByLabel("Personas que entran a la vez").fill("40")
    await p.getByRole("button", { name: "Registrarse" }).click()
    await p.getByText("Las contraseñas no son iguales").first().waitFor() // las contraseñas no coinciden
    await p.getByLabel("Confirmar contraseña").fill("una-clave-larga")
    await p.getByRole("button", { name: "Registrarse" }).click()
    await p.waitForURL(/\/dashboard\/?$/, { timeout: 90_000 })
    await p.getByText("Todavía no entró nadie.").waitFor()
    await p.getByRole("button", { name: "Ver en inglés" }).click()
    await p.getByText("Visits per day").first().waitFor()
    await ir(p, "/dashboard/members/", "Members")
    assert.equal(await p.getByText("Camila Flores").count(), 0) // cada gimnasio ve solo lo suyo
  },
}

const demora = Date.now()
// En GitHub la máquina es chica, y en la demostración cada visita arranca su propio Python: van de a dos.
const faltan = Object.entries(recorridos)
let fallas = 0
async function turno() {
  for (let siguiente; (siguiente = faltan.shift()); ) {
    const [nombre, recorrer] = siguiente
    try {
      await recorrer()
      console.log(`✓ ${nombre}`)
    } catch (e) {
      fallas++
      console.log(`✗ ${nombre}\n  ${String(e.stack).split("\n").slice(0, 12).join("\n  ")}`)
    }
  }
}
await Promise.all(Array.from({ length: process.env.CI ? 2 : faltan.length }, turno))
await navegador.close()
if (problemas.length) console.log(`Errores en las páginas:\n${problemas.join("\n")}`)
console.log(`${Math.round((Date.now() - demora) / 1000)} s`)
process.exit(fallas || problemas.length ? 1 : 0)
