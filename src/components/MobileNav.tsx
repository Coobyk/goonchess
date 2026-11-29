import { BookOpen, Library, Swords, Wrench, type LucideIcon } from 'lucide-react'
import { useAppStore, type View } from '@/store/useAppStore'
import { cn } from '@/lib/utils'

const NAV_ITEMS: { view: View; label: string; icon: LucideIcon }[] = [
  { view: 'play', label: 'Play', icon: Swords },
  { view: 'maker', label: 'Maker', icon: Wrench },
  { view: 'rulebook', label: 'Learn', icon: BookOpen },
]

function scrollToTop() {
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

export function MobileNav({
  variantsOpen,
  onOpenVariants,
}: {
  variantsOpen: boolean
  onOpenVariants: () => void
}) {
  const view = useAppStore((s) => s.view)
  const setView = useAppStore((s) => s.setView)

  const itemClass = (active: boolean) =>
    cn(
      'pixel-label relative flex h-[52px] min-w-0 flex-col items-center justify-center gap-0.5 text-xs font-medium leading-none transition-all active:scale-95',
      active ? 'text-foreground' : 'text-muted-foreground',
    )

  const renderViewItem = (item: (typeof NAV_ITEMS)[number]) => {
    const active = !variantsOpen && view === item.view
    const Icon = item.icon
    return (
      <button
        key={item.view}
        type="button"
        aria-current={active ? 'page' : undefined}
        onClick={() => {
          if (active) {
            scrollToTop()
          } else {
            setView(item.view)
          }
        }}
        className={itemClass(active)}
      >
        <span
          aria-hidden="true"
          className={cn(
            'absolute top-0 h-0.5 w-8 rounded-full bg-primary transition-opacity',
            active ? 'opacity-100' : 'opacity-0',
          )}
        />
        <Icon className="size-5" />
        <span>{item.label}</span>
      </button>
    )
  }

  return (
    <nav
      aria-label="Primary"
      className="bg-background/95 fixed inset-x-0 bottom-0 z-40 border-t-2 border-[color:var(--pixel-edge)] pb-[env(safe-area-inset-bottom,0px)] lg:hidden"
    >
      <div className="grid grid-cols-4 gap-2 px-2">
        {renderViewItem(NAV_ITEMS[0])}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={variantsOpen}
          onClick={onOpenVariants}
          className={itemClass(variantsOpen)}
        >
          <span
            aria-hidden="true"
            className={cn(
              'absolute top-0 h-0.5 w-8 rounded-full bg-primary transition-opacity',
              variantsOpen ? 'opacity-100' : 'opacity-0',
            )}
          />
          <Library className="size-5" />
          <span>Variants</span>
        </button>
        {renderViewItem(NAV_ITEMS[1])}
        {renderViewItem(NAV_ITEMS[2])}
      </div>
    </nav>
  )
}
