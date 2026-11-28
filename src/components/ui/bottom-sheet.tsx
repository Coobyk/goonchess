import * as React from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { XIcon } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from './popover'
import { useMediaQuery } from '@/lib/mediaQuery'
import { cn } from '@/lib/utils'

interface SheetDragContextValue {
  onRequestClose: () => void
}

const SheetDragContext = React.createContext<SheetDragContextValue | null>(null)

function BottomSheet({
  open,
  onOpenChange,
  children,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root>) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false)
  const isControlled = open !== undefined
  const actualOpen = isControlled ? open : uncontrolledOpen

  const handleOpenChange = React.useCallback(
    (next: boolean) => {
      if (!isControlled) setUncontrolledOpen(next)
      onOpenChange?.(next)
    },
    [isControlled, onOpenChange],
  )

  const ctx = React.useMemo(
    () => ({ onRequestClose: () => handleOpenChange(false) }),
    [handleOpenChange],
  )

  return (
    <SheetDragContext.Provider value={ctx}>
      <DialogPrimitive.Root
        data-slot="bottom-sheet"
        open={actualOpen}
        onOpenChange={handleOpenChange}
        {...props}
      >
        {children}
      </DialogPrimitive.Root>
    </SheetDragContext.Provider>
  )
}

function BottomSheetTrigger(props: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="bottom-sheet-trigger" {...props} />
}

function BottomSheetClose(props: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="bottom-sheet-close" {...props} />
}

function BottomSheetContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean
}) {
  const ctx = React.useContext(SheetDragContext)
  const panelRef = React.useRef<HTMLDivElement>(null)
  const dragRef = React.useRef<{
    pointerId: number
    startY: number
    lastY: number
    lastTime: number
    velocity: number
  } | null>(null)
  const [dragY, setDragY] = React.useState(0)
  const [dragging, setDragging] = React.useState(false)
  const [sheetHeight, setSheetHeight] = React.useState(360)

  const onHandlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !e.isPrimary) return
    e.currentTarget.setPointerCapture(e.pointerId)
    setSheetHeight(Math.max(240, panelRef.current?.getBoundingClientRect().height ?? 360))
    dragRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      lastY: e.clientY,
      lastTime: performance.now(),
      velocity: 0,
    }
    setDragging(true)
  }

  const onHandlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragRef.current
    if (!state || state.pointerId !== e.pointerId) return
    const now = performance.now()
    const dt = Math.max(1, now - state.lastTime)
    state.velocity = (e.clientY - state.lastY) / dt
    state.lastY = e.clientY
    state.lastTime = now
    const delta = Math.max(0, e.clientY - state.startY)
    setDragY(delta)
  }

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragRef.current
    if (!state || state.pointerId !== e.pointerId) return
    dragRef.current = null
    setDragging(false)
    const height = panelRef.current?.getBoundingClientRect().height ?? sheetHeight
    const delta = Math.max(0, e.clientY - state.startY)
    if (delta > height * 0.32 || state.velocity > 0.55) {
      setDragY(0)
      ctx?.onRequestClose()
    } else {
      setDragY(0)
    }
  }

  const backdropFactor = dragging ? Math.max(0.15, 1 - dragY / sheetHeight) : 1

  return (
    <DialogPrimitive.Portal data-slot="bottom-sheet-portal">
      <DialogPrimitive.Overlay
        data-slot="bottom-sheet-overlay"
        className="data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-0 z-50 bg-black/60 transition-opacity duration-150"
        style={dragging ? { opacity: backdropFactor } : undefined}
      />
      <DialogPrimitive.Content
        ref={panelRef}
        data-slot="bottom-sheet-content"
        className={cn(
          'bg-background text-foreground fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] w-full flex-col rounded-t-2xl border-t border-border shadow-2xl outline-none',
          'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom duration-200 ease-out',
          !dragging && 'transition-transform duration-200 ease-out',
          className,
        )}
        style={dragY > 0 ? { transform: `translate3d(0, ${dragY}px, 0)` } : undefined}
        {...props}
      >
        {/* Drag handle: touch-action: none stays strictly on the handle so sheet body scrolls normally. */}
        <div
          className="flex shrink-0 cursor-grab touch-none items-center justify-center pt-2.5 pb-2 active:cursor-grabbing"
          onPointerDown={onHandlePointerDown}
          onPointerMove={onHandlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          aria-hidden="true"
        >
          <span className="h-[5px] w-9 rounded-full bg-muted-foreground/35" />
        </div>

        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="bottom-sheet-close"
            className="text-muted-foreground hover:text-foreground active:scale-95 focus-visible:ring-ring absolute top-2 right-2 grid size-11 place-items-center rounded-full transition-all focus-visible:ring-2 focus-visible:outline-none pointer-fine:size-9"
          >
            <XIcon className="size-4" />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        )}

        <div className="scroll-region flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {children}
        </div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
}

function BottomSheetHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="bottom-sheet-header"
      className={cn('flex shrink-0 flex-col gap-1 pr-10 pb-3 text-left', className)}
      {...props}
    />
  )
}

function BottomSheetTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="bottom-sheet-title"
      className={cn('text-base font-semibold leading-tight', className)}
      {...props}
    />
  )
}

function BottomSheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="bottom-sheet-description"
      className={cn('text-muted-foreground text-xs leading-relaxed', className)}
      {...props}
    />
  )
}

function BottomSheetFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="bottom-sheet-footer"
      className={cn('mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)}
      {...props}
    />
  )
}

/**
 * Renders a Radix Popover on wider screens (>= 768px) and a native-feeling
 * drag-to-dismiss BottomSheet on phones (< 768px).
 */
function ResponsivePanel({
  open,
  onOpenChange,
  trigger,
  title,
  description,
  children,
  popoverClassName,
  popoverAlign = 'center',
  sheetClassName,
  onCloseAutoFocus,
}: {
  open?: boolean
  onOpenChange?: (open: boolean) => void
  trigger: React.ReactNode
  title: React.ReactNode
  description?: React.ReactNode
  children: React.ReactNode
  popoverClassName?: string
  popoverAlign?: 'start' | 'center' | 'end'
  sheetClassName?: string
  onCloseAutoFocus?: (event: Event) => void
}) {
  const isDesktop = useMediaQuery('(min-width: 768px)')

  if (isDesktop) {
    return (
      <Popover open={open} onOpenChange={onOpenChange}>
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
        <PopoverContent
          className={popoverClassName}
          align={popoverAlign}
          onCloseAutoFocus={onCloseAutoFocus}
        >
          {children}
        </PopoverContent>
      </Popover>
    )
  }

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange}>
      <BottomSheetTrigger asChild>{trigger}</BottomSheetTrigger>
      <BottomSheetContent className={sheetClassName} onCloseAutoFocus={onCloseAutoFocus}>
        <BottomSheetHeader>
          <BottomSheetTitle>{title}</BottomSheetTitle>
          {description && <BottomSheetDescription>{description}</BottomSheetDescription>}
        </BottomSheetHeader>
        {children}
      </BottomSheetContent>
    </BottomSheet>
  )
}

export {
  BottomSheet,
  BottomSheetTrigger,
  BottomSheetClose,
  BottomSheetContent,
  BottomSheetHeader,
  BottomSheetTitle,
  BottomSheetDescription,
  BottomSheetFooter,
  ResponsivePanel,
}
