import type { Metadata } from "next"
import "./globals.css"
import ClientRootLayout from "./ClientRootLayout"

export const metadata: Metadata = {
  title: "EzTo, gestión de gimnasios",
  description: "Miembros, clases, pagos y tienda de un gimnasio, con tarjetas NFC en la puerta.",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning>
      <body>
        <ClientRootLayout>{children}</ClientRootLayout>
      </body>
    </html>
  )
}
