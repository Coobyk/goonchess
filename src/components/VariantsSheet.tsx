import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Check, Search } from 'lucide-react'
import { TEMPLATES, blankVariant } from '@/engine/templates'
import type { SavedVariant } from '@/lib/persist'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetHeader,
  BottomSheetTitle,
} from './ui/bottom-sheet'
import { Button } from './ui/button'
import { Input } from './ui/input'

type Template = (typeof TEMPLATES)[number]

function SectionLabel({ children, count }: { children: string; count?: number }) {
  return (
    <div className="flex items-baseline justify-between gap-2 px-1 pt-4 pb-1.5">
      <span className="text-muted-foreground text-[11px] font-semibold uppercase tracking-[0.16em]">
        {children}
      </span>
      {count !== undefined && (
        <span className="text-muted-foreground/70 font-mono text-[10px] tabular-nums">{count}</span>
      )}
    </div>
  )
}

function ActiveBadge() {
  return (
    <span className="bg-primary text-primary-foreground inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide">
      <Check className="size-3" /> Active
    </span>
  )
}

export function VariantsSheet({
  open,
  onOpenChange,
  onOpenLibrary,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onOpenLibrary: () => void
}) {
  const variant = useAppStore((s) => s.variant)
  const library = useAppStore((s) => s.library)
  const playVariant = useAppStore((s) => s.playVariant)
  const loadVariantIntoMaker = useAppStore((s) => s.loadVariantIntoMaker)
  const setMakerTab = useAppStore((s) => s.setMakerTab)
  const setView = useAppStore((s) => s.setView)
  const [query, setQuery] = useState('')

  const normalizedQuery = query.trim().toLowerCase()
  const filteredTemplates = useMemo(
    () =>
      TEMPLATES.filter((template) =>
        !normalizedQuery
          ? true
          : `${template.name} ${template.description}`.toLowerCase().includes(normalizedQuery),
      ),
    [normalizedQuery],
  )
  const filteredLibrary = useMemo(
    () =>
      library.filter((entry) =>
        !normalizedQuery ? true : entry.name.toLowerCase().includes(normalizedQuery),
      ),
    [library, normalizedQuery],
  )
  const activeSavedEntryId = useMemo(() => {
    let best: SavedVariant | null = null
    for (const entry of library) {
      if (variant.id !== entry.variant.id || variant.name !== entry.variant.name) continue
      if (!best || entry.updatedAt > best.updatedAt) best = entry
    }
    return best?.id ?? null
  }, [library, variant.id, variant.name])

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) setQuery('')
    onOpenChange(nextOpen)
  }

  const close = () => handleOpenChange(false)

  const openBlank = (size: number) => {
    loadVariantIntoMaker(blankVariant(size, size))
    setMakerTab('board')
    setView('maker')
    toast.success(`Blank ${size}×${size} loaded`)
    close()
  }

  const playTemplate = (template: Template) => {
    playVariant(template.build())
    toast.success(`${template.name} loaded`)
    close()
  }

  const playSaved = (entry: SavedVariant) => {
    playVariant(entry.variant)
    toast.success(`${entry.name} loaded`)
    close()
  }

  const manageLibrary = () => {
    close()
    onOpenLibrary()
  }

  const isTemplateActive = (template: Template) => variant.id === template.id

  return (
    <BottomSheet open={open} onOpenChange={handleOpenChange}>
      <BottomSheetContent className="max-h-[86dvh]">
        <BottomSheetHeader>
          <BottomSheetTitle>Variants</BottomSheetTitle>
          <BottomSheetDescription>
            Search, play a built-in variant, or start a blank board.
          </BottomSheetDescription>
        </BottomSheetHeader>

        <div className="relative">
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search variants…"
            aria-label="Search variants"
            className="h-11 pl-9 text-base"
          />
        </div>

        <div className="grid grid-cols-3 gap-2 pt-3">
          <Button
            type="button"
            variant="secondary"
            className="h-11 px-2 text-[12px] font-medium"
            onClick={() => openBlank(8)}
          >
            <span className="min-[390px]:hidden">8×8</span>
            <span className="hidden min-[390px]:inline">Blank 8×8</span>
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="h-11 px-2 text-[12px] font-medium"
            onClick={() => openBlank(12)}
          >
            <span className="min-[390px]:hidden">12×12</span>
            <span className="hidden min-[390px]:inline">Blank 12×12</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-11 px-2 text-[12px] font-medium"
            onClick={manageLibrary}
          >
            <span className="min-[390px]:hidden">Library</span>
            <span className="hidden min-[390px]:inline">Manage saved</span>
          </Button>
        </div>

        {library.length > 0 && (
          <section aria-labelledby="your-variants-heading">
            <div id="your-variants-heading">
              <SectionLabel count={library.length}>Your variants</SectionLabel>
            </div>
            {filteredLibrary.length === 0 ? (
              <p className="text-muted-foreground px-1 py-2 text-sm">No saved variants match.</p>
            ) : (
              <div className="space-y-2">
                {filteredLibrary.map((entry) => {
                  const active = entry.id === activeSavedEntryId
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => playSaved(entry)}
                      className={cn(
                        'flex min-h-12 w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-all active:scale-[0.98]',
                        active ? 'bg-primary/10' : 'hover:bg-muted',
                      )}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{entry.name}</span>
                        <span className="text-muted-foreground block text-xs leading-5">
                          {entry.variant.board.width}×{entry.variant.board.height} ·{' '}
                          {entry.variant.pieceTypes.length} pieces
                        </span>
                      </span>
                      {active && <ActiveBadge />}
                    </button>
                  )
                })}
              </div>
            )}
          </section>
        )}

        <section aria-labelledby="built-in-variants-heading" className="pb-2">
          <div id="built-in-variants-heading">
            <SectionLabel count={TEMPLATES.length}>Built-in variants</SectionLabel>
          </div>
          {filteredTemplates.length === 0 ? (
            <p className="text-muted-foreground px-1 py-2 text-sm">No built-in variants match.</p>
          ) : (
            <div className="space-y-2">
              {filteredTemplates.map((template) => {
                const active = isTemplateActive(template)
                return (
                  <button
                    key={template.id}
                    type="button"
                    onClick={() => playTemplate(template)}
                    className={cn(
                      'flex min-h-12 w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-all active:scale-[0.98]',
                      active ? 'bg-primary/10' : 'hover:bg-muted',
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{template.name}</span>
                      <span className="text-muted-foreground line-clamp-2 block text-xs leading-5">
                        {template.description}
                      </span>
                    </span>
                    {active && <ActiveBadge />}
                  </button>
                )
              })}
            </div>
          )}
        </section>
      </BottomSheetContent>
    </BottomSheet>
  )
}
