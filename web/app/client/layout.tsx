"use client"

import { useRouter } from "next/navigation"
import { useEffect } from "react"
import { ClientSidebar } from "@/components/client-sidebar"
import { useAuth } from "@/lib/auth-context"

export default function ClientLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()
  const router = useRouter()
  const destino = loading ? null : !user ? "/login" : user.role !== "gym_member" ? "/dashboard" : null

  useEffect(() => {
    if (destino) router.replace(destino)
  }, [destino, router])

  if (loading || destino) return null
  return (
    <div className="md:flex">
      <ClientSidebar />
      <main className="min-w-0 flex-1 p-4 md:p-6 lg:p-8">{children}</main>
    </div>
  )
}
