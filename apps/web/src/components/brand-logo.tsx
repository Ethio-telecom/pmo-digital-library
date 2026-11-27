import pmoLogo from "@/assets/pmo-logo.jpg"
import { cn } from "@/lib/utils"

export function BrandLogo({ className }: { className?: string }) {
  return (
    <img
      src={pmoLogo}
      alt="Office of the Prime Minister"
      className={cn("block rounded-full object-cover", className)}
    />
  )
}
