"use client";
import { useCanvasActive } from "@/components/lume/canvas-host";
import * as React from "react"
import { cn } from "@/lib/utils"
import { Tooltip as TooltipPrimitive } from "radix-ui"

/** Lets `Hint` know a provider is already above it, so the bar's hints share one skip-delay window. */
const InsideProvider = React.createContext(false)

function TooltipProvider({
  delayDuration = 0,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Provider>) {
  return (
    <InsideProvider value>
      <TooltipPrimitive.Provider
        data-slot="tooltip-provider"
        delayDuration={delayDuration}
        {...props}
      />
    </InsideProvider>
  )
}

function Tooltip({
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Root>) {
  return <TooltipPrimitive.Root data-slot="tooltip" {...props} />
}

function TooltipTrigger({
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Trigger>) {
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" {...props} />
}

function TooltipContent({
  className,
  sideOffset = 0,
  children,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Content>) {
  const canvasActive = useCanvasActive();
  if (!canvasActive) return null;
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        data-slot="tooltip-content"
        sideOffset={sideOffset}
        className={cn(
          "z-50 inline-flex w-fit max-w-xs origin-(--radix-tooltip-content-transform-origin) items-center gap-1.5 rounded-md bg-foreground px-3 py-1.5 text-xs text-background has-data-[slot=kbd]:pr-1.5 **:data-[slot=kbd]:relative **:data-[slot=kbd]:isolate **:data-[slot=kbd]:z-50 **:data-[slot=kbd]:rounded-sm data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
          className
        )}
        {...props}
      >
        {children}
        <TooltipPrimitive.Arrow className="z-50 size-2.5 translate-y-[calc(-50%_-_2px)] rotate-45 rounded-[2px] bg-foreground fill-foreground" />
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  )
}

/** Explanatory hints wait a beat, so moving the pointer across a bar does not flash them. */
const HINT_DELAY = 400

/**
 * A short explanation for a control: what a concept is or what happens when it is used, in one
 * sentence that does not repeat the label. It opens on hover and on keyboard focus, closes with
 * Escape or a press, and the control is described by it (`aria-describedby`) while it is open. A
 * touch never opens it, so it cannot block a tap, and it holds nothing the person needs to act:
 * anything essential also stays in the visible text or the control's accessible name.
 *
 * `children` is the one control the hint belongs to; it must take a ref and pointer events (a
 * disabled button does not, so wrap it in a span). With no `label` the child renders as it is.
 */
function Hint({
  label,
  side = "top",
  align = "center",
  children,
}: {
  label?: React.ReactNode
  side?: React.ComponentProps<typeof TooltipPrimitive.Content>["side"]
  align?: React.ComponentProps<typeof TooltipPrimitive.Content>["align"]
  children: React.ReactElement
}) {
  const inside = React.useContext(InsideProvider)
  if (!label) return children
  const hint = (
    <Tooltip delayDuration={HINT_DELAY}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={side} align={align} sideOffset={6} collisionPadding={8} className="max-w-[260px] text-pretty leading-snug">
        {label}
      </TooltipContent>
    </Tooltip>
  )
  return inside ? hint : <TooltipProvider>{hint}</TooltipProvider>
}

export { Hint, Tooltip, TooltipContent, TooltipProvider, TooltipTrigger }
