"use client"

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ThemeProvider } from "next-themes"
import { useState } from "react"
import { Toaster } from "sonner"
import { AvisoDemo } from "@/components/aviso-demo"
import { DEMO, ErrorApi } from "@/lib/api"
import { AuthProvider } from "@/lib/auth-context"
import { LanguageProvider } from "@/lib/idioma"

export default function ClientRootLayout({ children }: { children: React.ReactNode }) {
  const [cache] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 5_000,
            // Un error del pedido no se arregla repitiéndolo; uno de conexión, a veces sí.
            retry: (veces, e) => veces < 2 && (!(e instanceof ErrorApi) || e.estado === 0 || e.estado >= 500),
          },
        },
      }),
  )
  return (
    <QueryClientProvider client={cache}>
      <LanguageProvider>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <AuthProvider>
            {DEMO && <AvisoDemo />}
            {children}
          </AuthProvider>
          <Toaster position="bottom-right" richColors closeButton />
        </ThemeProvider>
      </LanguageProvider>
    </QueryClientProvider>
  )
}
