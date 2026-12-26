import { Dumbbell } from "lucide-react"
import { cn } from "@/lib/utils"

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-2 text-xl font-bold", className)}>
      <Dumbbell className="h-6 w-6 text-orange-500" aria-hidden />
      EzTo
    </span>
  )
}
