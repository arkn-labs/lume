import type { ComponentProps } from "react"
import { DotsThreeIcon } from "@/components/ui/icons"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/**
 * The "⋯" that opens a menu of secondary actions (DESIGN.md, "Controls"): an outline icon button, so
 * its edge and its glyph in the text color show at rest, 32px (44px on a phone). Put it inside a
 * `DropdownMenuTrigger asChild`; `label` is its accessible name ("Mais ações do caso").
 */
export function MoreButton({ label, size = "icon", className, ...props }: Omit<ComponentProps<typeof Button>, "variant" | "size" | "children"> & {
  label: string
  size?: "icon" | "icon-sm"
}) {
  return (
    <Button variant="outline" size={size} aria-label={label} className={cn("shrink-0", className)} {...props}>
      <DotsThreeIcon aria-hidden="true" className="size-5" />
    </Button>
  )
}
