# EzTo

Un sistema para manejar un gimnasio: miembros, planes, clases, pagos, tienda y la puerta. El miembro entra acercando una tarjeta NFC al teléfono de recepción, y con la misma tarjeta paga lo que compra. Tiene app de Android, panel web y servidor.

| Lector | Entrada | Vincular una tarjeta | Vender |
| :---: | :---: | :---: | :---: |
| <img src="docs/lector-inicio.png" alt="Pantalla principal del lector" width="200"> | <img src="docs/lector-entrada.png" alt="Entrada concedida a una miembro" width="200"> | <img src="docs/lector-vincular.png" alt="Código para vincular una tarjeta" width="200"> | <img src="docs/lector-tienda.png" alt="Productos elegidos para cobrar" width="200"> |

**[Probar la web en el navegador](https://cesarveraa.github.io/ezto/login/)**: trae un gimnasio inventado y botones para entrar como dueña, recepción, entrenadora o miembro. La primera carga tarda, porque el servidor corre dentro de tu navegador.

**[Descargar el lector para Android](https://cesarveraa.github.io/ezto/ezto-lector.apk)**: se conecta a un EzTo que tengas corriendo, por ejemplo con Docker en tu computadora.

## Qué hace cada persona

| Quién | Qué puede hacer |
| --- | --- |
| **Dueño o gerente** | Todo: planes, promociones, clases, personal, productos, proveedores, analíticas y reportes en CSV |
| **Recepción** | Registrar miembros, vender planes, cargar saldo, vincular tarjetas, vender en la tienda y mover el inventario |
| **Entrenadores** | Ver a los miembros sin sus saldos, tomar asistencia y atender la puerta |
| **Miembros** | Reservar clases, elegir un plan, ver su saldo, sus pagos y sus visitas |

El servidor comprueba estos permisos en cada pedido; la web solo esconde lo que no corresponde.

## Cómo funciona

- **La puerta.** La primera vez que pasa la tarjeta, el miembro entra; la siguiente, sale. Si la tarjeta no se conoce, el plan venció o la cuenta está suspendida, no pasa y queda una alerta. Para salir no se exige nada.
- **Las tarjetas.** Recepción pide un código en el panel, lo escribe en el lector y acerca la tarjeta. El código dura cinco minutos.
- **El saldo.** Se carga en recepción y sirve para planes, eventos y productos. Nunca queda en negativo, aunque dos cobros lleguen a la vez.
- **Las renovaciones.** Un plan nuevo empieza cuando termina el anterior. Si el miembro activó la renovación, se cobra de su saldo cuando vuelve: quien dejó de ir no sigue pagando.
- **Las promociones.** Descuentos por porcentaje o monto y meses de regalo, con código o automáticas. Si hay varias automáticas, se usa la que más conviene al miembro.
- **La tienda.** Cada venta, compra, merma o conteo queda en el historial del inventario, y el panel avisa qué falta reponer.

## Versión web

El panel del gimnasio, en español e inglés, con modo claro y oscuro.

![Panel del gimnasio con ingresos, visitas y accesos recientes](docs/panel.png)

| Clases de la semana | Venta en la tienda |
| :---: | :---: |
| ![Calendario semanal de clases](docs/clases.png) | ![Venta de productos en recepción](docs/venta.png) |

El miembro tiene su propia parte, pensada para el teléfono:

| Su cuenta | Reservar una clase | Planes y saldo |
| :---: | :---: | :---: |
| <img src="docs/miembro-inicio.png" alt="Inicio de una miembro" width="220"> | <img src="docs/miembro-horario.png" alt="Horario con reservas" width="220"> | <img src="docs/miembro-pagos.png" alt="Saldo, membresía y planes" width="220"> |

## Cómo está hecho

```mermaid
flowchart LR
    W[Web] --> C[Caddy]
    L[Lector Android] --> C
    C --> A[cuentas]
    C --> B[socios]
    C --> D[agenda]
    C --> E[tienda]
    A & B & D & E --> P[(PostgreSQL, una base por servicio)]
```

| Carpeta | Qué tiene |
| --- | --- |
| `servicios/` | Cuatro servicios en Python con FastAPI: `cuentas` (acceso, gimnasio y personal), `socios` (miembros, planes, pagos y puerta), `agenda` (clases, eventos y reservas) y `tienda` (productos, ventas, inventario y proveedores) |
| `web/` | La web, con Next.js, Tailwind y Radix |
| `lector/` | La app del lector, con Flutter |

Cada servicio tiene su base y le pide a los otros lo que necesita. Una venta con saldo, por ejemplo, aparta los productos en `tienda` y cobra en `socios`; si `socios` no responde, queda por confirmar y se vuelve a intentar sin cobrar dos veces.

No hace falta ninguna clave de terceros. En la demostración, el mismo Python de `servicios/` corre en el navegador con [Pyodide](https://pyodide.org).

## Correrlo en tu computadora

Con Docker:

```bash
git clone https://github.com/cesarveraa/ezto.git
cd ezto
docker compose up -d --build
```

Queda en <http://localhost:8080> con el gimnasio de ejemplo. La contraseña de todas las cuentas es `ezto1234`:

| Cuenta | Correo |
| --- | --- |
| Dueña | `duena@example.com` |
| Recepción | `recepcion@example.com` |
| Entrenadora | `entrenadora@example.com` |
| Miembro | `miembro@example.com` |

**Para un gimnasio propio**, crea un archivo `.env` antes del primer arranque y después registra tu gimnasio desde la web:

```bash
EJEMPLOS=0
CLAVE_BASE=una-clave-larga-con-letras-y-numeros
```

Si lo vas a abrir fuera de tu red, ponlo detrás de HTTPS.

### Conectar el lector

Con el teléfono en la misma red wifi, abre la app, escribe la dirección de tu computadora, por ejemplo `192.168.1.50:8080`, y entra con una cuenta del personal. Si el teléfono no tiene NFC, puedes escribir el número de la tarjeta; el de Camila Flores, la miembro de ejemplo, es `04A1B2C3D4E5F6`.

## Cambiar el código

Con Python 3.13 y Node.js 24, sin Docker ni PostgreSQL:

```bash
# en una terminal
cd servicios
python -m venv .venv && . .venv/bin/activate
pip install -r requirements-pruebas.txt
EJEMPLOS=1 uvicorn --factory ezto.servicio:crear_app --reload

# en otra
cd web
npm install
npm run dev
```

La web queda en <http://localhost:4000>. Así los cuatro servicios corren juntos y guardan en SQLite.

| Para | Comando |
| --- | --- |
| Probar los servicios | `pytest`, en `servicios/` |
| Recorrer la web en Chrome con cada tipo de cuenta | `npm run recorrido`, en `web/`, con las dos terminales abiertas |
| Armar la demostración | `npm run demo`, en `web/` |
| Probar el lector | `flutter test`, en `lector/` |
| Compilar el lector | `flutter build apk --release`, en `lector/`, con Flutter 3.50, Java 21 y el SDK de Android |

## Historia

EzTo empezó en 2025 como un proyecto de universidad en grupo, con más servicios y claves de varias plataformas. Ahí me tocaron la tienda, el inventario, las compras y los proveedores.

En esta versión se agregó todo lo necesario para que funcione completo en una sola computadora: se conservan las pantallas y los colores del proyecto original, y los servicios se escribieron de nuevo.

## Límites

- El lector se probó en un emulador, escribiendo el número de la tarjeta. Falta probarlo con tarjetas y teléfonos reales.
- El lector identifica la tarjeta por su número, que se puede copiar. Sirve para llevar el control en recepción, no como cerradura de seguridad.
- La app no abre una puerta ni un torniquete: muestra si la persona puede pasar.
- Los pagos con QR, tarjeta o transferencia se anotan; EzTo no se conecta con ningún banco.
- No envía correos. Al personal, el dueño puede ponerle una contraseña nueva; un miembro que olvida la suya todavía no puede recuperarla.
- En la demostración, los datos se quedan en tu navegador y vuelven a empezar al día siguiente.

## Equipo

El proyecto original lo hicimos:

- Cesar Vera
- Christian Mendoza
- Jordan M
- Jhulianna Tarqui
- Santiago Machicado

## Contacto

Cesar Vera: [LinkedIn](https://www.linkedin.com/in/cesar-mateo-vera) o [cesar.vera.andrade@gmail.com](mailto:cesar.vera.andrade@gmail.com).
