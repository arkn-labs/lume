import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
// Imported from the primitive package, not the unified "radix-ui" barrel. Pulling the barrel into
// a Next.js special file (not-found.tsx) crashes the Rust analyser vinext runs at build time.
import { Slot } from "@radix-ui/react-slot"

/*
 * Emphasis follows DESIGN.md ("Controls", "Buttons"): `default` is the one ink action of a view, a
 * dialog or a block; `outline` is every other action that stands on its own, drawn as a card-white
 * button with a visible edge at rest; `secondary` is a tinted control; `ghost` has no resting shape and
 * is only for actions whose place already says they are actions (Cancelar beside the ink button, an
 * overlay's close, a toolbar inside a field). Hover and pressed change color only.
 */
const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-[7px] border border-transparent bg-clip-padding text-sm whitespace-nowrap transition-[color,background-color,border-color,box-shadow] duration-150 ease-(--ease) outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary font-medium text-primary-foreground hover:bg-primary/85 active:bg-primary/75",
        outline:
          "border-control-edge bg-card font-medium text-foreground hover:bg-secondary active:bg-secondary-hover aria-expanded:bg-secondary",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary-hover active:bg-secondary-hover aria-expanded:bg-secondary-hover aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-accent hover:text-foreground active:bg-selected aria-expanded:bg-accent aria-expanded:text-foreground",
        destructive:
          "border-destructive/50 bg-transparent text-destructive hover:bg-destructive/10 active:bg-destructive/15 focus-visible:ring-destructive/20",
        link: "text-primary underline decoration-input/40 underline-offset-4 hover:decoration-current",
      },
      size: {
        default:
          "h-9 gap-1.5 px-3.5 max-md:h-11 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        xs: "h-6 gap-1 px-2 text-xs has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 px-2.5 text-[13px] max-md:h-11 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-11 gap-1.5 px-5 has-data-[icon=inline-end]:pr-4 has-data-[icon=inline-start]:pl-4",
        icon: "size-8 max-md:size-11",
        "icon-xs": "size-6 [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-7 max-md:size-11",
        "icon-lg": "size-9 max-md:size-11",
      },
    },
    // Pills: the primary action carries a little more room than the outlined ones.
    compoundVariants: [{ variant: "default", size: "default", class: "px-4" }],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
