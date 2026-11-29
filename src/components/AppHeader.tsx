import { type MouseEvent } from 'react'
import { toast } from 'sonner'
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  FileJson,
  Library,
  Plus,
  Swords,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react'
import { TEMPLATES, blankVariant } from '@/engine/templates'
import type { SavedVariant } from '@/lib/persist'
import { useAppStore } from '@/store/useAppStore'
import { SOUND_PACKS, findPack } from '@/lib/soundPacks'
import { playSound } from '@/lib/sound'
import { Button } from './ui/button'
import { ResponsivePanel } from './ui/bottom-sheet'
import { Separator } from './ui/separator'
import { Switch } from './ui/switch'
import { cn } from '@/lib/utils'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu'
import { ToggleGroup, ToggleGroupItem } from './ui/toggle-group'
import { ThemeToggle } from './ThemeToggle'
import { PixelDitherEdge } from './PixelDitherEdge'

type Template = (typeof TEMPLATES)[number]

function LibrarySectionLabel({ children, count }: { children: string; count?: number }) {
  return (
    <div className="flex items-baseline justify-between gap-2 px-2 pb-1 pt-1.5">
      <span className="text-muted-foreground text-[10px] font-semibold uppercase tracking-[0.16em]">
        {children}
      </span>
      {count !== undefined && (
        <span className="text-muted-foreground/70 font-mono text-[10px] tabular-nums">{count}</span>
      )}
    </div>
  )
}

/**
 * The templates and the saved variants, laid out as a scannable menu. Each
 * entry stacks its description under the name so the copy always lines up,
 * however long the names are.
 */
function LibraryMenuItems({
  library,
  onPlayTemplate,
  onPlaySaved,
  onManage,
}: {
  library: SavedVariant[]
  onPlayTemplate: (template: Template) => void
  onPlaySaved: (entry: SavedVariant) => void
  onManage: () => void
}) {
  const itemClass = 'group items-start gap-2 rounded-sm px-2 py-1.5 focus:bg-accent/80'

  return (
    <>
      <LibrarySectionLabel count={TEMPLATES.length}>Variants</LibrarySectionLabel>
      <div className="grid grid-cols-2 gap-0.5">
        {TEMPLATES.map((template) => (
          <DropdownMenuItem
            key={template.id}
            onClick={() => onPlayTemplate(template)}
            className={itemClass}
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium leading-4 decoration-muted-foreground/70 underline-offset-2 group-hover:underline group-focus:underline">
                {template.name}
              </span>
              <span className="text-muted-foreground block truncate text-[11px] leading-4">
                {template.description}
              </span>
            </span>
          </DropdownMenuItem>
        ))}
      </div>

      {library.length > 0 && (
        <>
          <DropdownMenuSeparator className="mx-0 my-1.5" />
          <LibrarySectionLabel count={library.length}>Your variants</LibrarySectionLabel>
          <div className="grid gap-0.5">
            {library.map((entry) => (
              <DropdownMenuItem
                key={entry.id}
                onClick={() => onPlaySaved(entry)}
                className={itemClass}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium leading-4 decoration-muted-foreground/70 underline-offset-2 group-hover:underline group-focus:underline">
                    {entry.name}
                  </span>
                  <span className="text-muted-foreground block truncate text-[11px] leading-4">
                    {entry.variant.board.width}×{entry.variant.board.height} ·{' '}
                    {entry.variant.pieceTypes.length} pieces · saved{' '}
                    {new Date(entry.updatedAt).toLocaleDateString()}
                  </span>
                </span>
              </DropdownMenuItem>
            ))}
          </div>
        </>
      )}

      <DropdownMenuSeparator className="mx-0 my-1.5" />
      <DropdownMenuItem onClick={onManage} className={cn(itemClass, 'items-center')}>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-medium leading-4">Manage the library</span>
          <span className="text-muted-foreground block truncate text-[11px] leading-4">
            Save, load or delete your variants
          </span>
        </span>
        <ChevronRight className="text-muted-foreground size-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
      </DropdownMenuItem>
    </>
  )
}

function SoundSettings() {
  const soundEnabled = useAppStore((s) => s.soundEnabled)
  const setSoundEnabled = useAppStore((s) => s.setSoundEnabled)
  const soundPack = useAppStore((s) => s.soundPack)
  const setSoundPack = useAppStore((s) => s.setSoundPack)

  return (
    <div className="space-y-3">
      <label
        htmlFor="sound-enabled"
        className="flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-lg px-1 active:bg-muted/60"
      >
        <span>
          <span className="block text-sm font-medium">Sounds</span>
          <span className="text-muted-foreground block text-xs">{soundEnabled ? 'On' : 'Muted'}</span>
        </span>
        <Switch
          id="sound-enabled"
          aria-label="Enable sounds"
          checked={soundEnabled}
          onCheckedChange={setSoundEnabled}
        />
      </label>
      <Separator />
      <div className="space-y-2">
        <p className="text-sm font-medium">Sound pack</p>
        {SOUND_PACKS.map((pack) => (
          <button
            key={pack.id}
            type="button"
            onClick={() => {
              setSoundPack(pack.id)
              playSound('move')
            }}
            className={cn(
              'flex min-h-11 w-full flex-col items-start justify-center gap-0.5 rounded-lg border px-3 py-2 text-left transition-all active:scale-[0.98]',
              soundPack === pack.id ? 'border-primary bg-primary/10' : 'hover:bg-muted',
            )}
          >
            <span className="text-sm font-medium">{pack.name}</span>
            <span className="text-muted-foreground text-xs">{pack.description}</span>
          </button>
        ))}
        <p className="text-muted-foreground pt-1 text-[11px]">{findPack(soundPack).credit}</p>
      </div>
    </div>
  )
}

function SoundPanel() {
  const soundEnabled = useAppStore((s) => s.soundEnabled)

  return (
    <ResponsivePanel
      trigger={
        <Button
          variant="ghost"
          size="icon"
          className="size-10 sm:size-11 lg:size-9"
          aria-label="Sound settings"
          title="Sound settings"
        >
          {soundEnabled ? <Volume2 /> : <VolumeX />}
        </Button>
      }
      title="Sound settings"
      description="Turn move sounds on or off and choose the sound pack."
      popoverAlign="end"
      popoverClassName="w-72"
      sheetClassName="max-h-[78dvh]"
    >
      <SoundSettings />
    </ResponsivePanel>
  )
}

const BLANK_BOARDS: { size: number; toast: string }[] = [
  { size: 8, toast: 'Blank board' },
  { size: 12, toast: 'Blank 12×12' },
]

export function AppHeader({
  onOpenVariants,
  onOpenLibrary,
  onOpenShare,
}: {
  onOpenVariants: () => void
  onOpenLibrary: () => void
  onOpenShare: () => void
}) {
  const view = useAppStore((s) => s.view)
  const setView = useAppStore((s) => s.setView)
  const setMakerTab = useAppStore((s) => s.setMakerTab)
  const loadVariantIntoMaker = useAppStore((s) => s.loadVariantIntoMaker)
  const playVariant = useAppStore((s) => s.playVariant)
  const library = useAppStore((s) => s.library)
  const variant = useAppStore((s) => s.variant)

  /**
   * The logo is home: the root, with no game code and no variant hash left on
   * the address. Modified clicks are left to the browser, so new-tab works.
   */
  const goHome = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
    event.preventDefault()
    const store = useAppStore.getState()
    store.applyRoute({ view: 'play', makerTab: 'board', gameCode: null })
    // Home is a fresh board, not the position that was being played.
    store.resetGame()
    window.history.pushState(null, '', '/')
    window.scrollTo({ top: 0 })
  }

  const loadTemplate = (build: () => ReturnType<typeof blankVariant>, name: string) => {
    loadVariantIntoMaker(build())
    setMakerTab('board')
    setView('maker')
    toast.success(`${name} loaded`)
  }

  /** A template opens in the Play view, ready to be played. */
  const playTemplate = (build: () => ReturnType<typeof blankVariant>, name: string) => {
    playVariant(build())
    toast.success(`${name} loaded`)
  }

  /** The templates and the saved variants, all in one list. */
  const libraryItems = (
    <LibraryMenuItems
      library={library}
      onPlayTemplate={(template) => playTemplate(template.build, template.name)}
      onPlaySaved={(entry) => playVariant(entry.variant)}
      onManage={onOpenLibrary}
    />
  )

  return (
    <header className="bg-background/95 safe-top sticky top-0 z-40 overflow-hidden border-b-2 border-[color:var(--pixel-edge)]">
      <PixelDitherEdge />
      <div className="mx-auto flex h-12 w-full max-w-[1500px] items-center gap-0.5 px-2 sm:px-4 lg:h-16 lg:gap-1.5 lg:px-8">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 lg:flex-none lg:gap-3">
          <a
            href="/"
            aria-label="Goonchess home"
            onClick={goHome}
            className="font-pixel flex h-11 shrink-0 items-center text-[17px] font-extrabold tracking-tight transition-opacity hover:opacity-90 active:scale-[0.98] lg:text-xl"
          >
            Goon
            <span className="ml-1 rounded-md bg-primary px-1.5 py-0.5 text-primary-foreground">
              chess
            </span>
          </a>
          <button
            type="button"
            onClick={onOpenVariants}
            aria-haspopup="dialog"
            aria-label={`Choose a variant. Current: ${variant.name}`}
            className="flex h-11 min-w-0 max-w-[38vw] items-center gap-1 rounded-full border bg-muted/50 px-3 text-xs font-medium transition-all active:scale-95 lg:hidden"
          >
            <span className="truncate">{variant.name}</span>
            <ChevronDown className="size-3.5 shrink-0 opacity-60" />
          </button>
          <div className="hidden min-w-0 lg:block">
            <p className="text-muted-foreground max-w-56 truncate text-xs">{variant.name}</p>
          </div>
        </div>

        <div className="hidden items-center gap-1.5 lg:flex lg:mx-auto">
          <ToggleGroup
            type="single"
            value={view}
            onValueChange={(v) => {
              if (v) setView(v as 'play' | 'maker' | 'rulebook')
            }}
          >
            <ToggleGroupItem
              value="play"
              aria-label="Play"
              className="gap-1.5 px-3 py-1.5 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:shadow-none"
            >
              <Swords /> <span className="hidden sm:inline">Play</span>
            </ToggleGroupItem>
            <ToggleGroupItem
              value="maker"
              aria-label="Maker"
              className="gap-1.5 px-3 py-1.5 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:shadow-none"
            >
              <Wrench /> <span className="hidden sm:inline">Maker</span>
            </ToggleGroupItem>
            <ToggleGroupItem
              value="rulebook"
              aria-label="Learn"
              className="gap-1.5 px-3 py-1.5 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:shadow-none"
            >
              <BookOpen /> <span className="hidden sm:inline">Learn</span>
            </ToggleGroupItem>
          </ToggleGroup>
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-0.5 lg:ml-0 lg:gap-1">
          <div className="hidden items-center gap-1 lg:flex">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="gap-1.5" aria-label="New variant">
                  <Plus />
                  <span className="hidden md:inline">New</span>
                  <ChevronDown className="opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>New</DropdownMenuLabel>
                {BLANK_BOARDS.map(({ size, toast }) => (
                  <DropdownMenuItem
                    key={size}
                    onClick={() => loadTemplate(() => blankVariant(size, size), toast)}
                  >
                    <Plus className="text-muted-foreground" />
                    Blank {size}×{size} board
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={onOpenLibrary}>
                  <Library className="text-muted-foreground" />
                  Save the current variant
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => {
                    setMakerTab('board')
                    setView('maker')
                  }}
                >
                  <Wrench className="text-muted-foreground" />
                  Open the Maker
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="gap-1.5" aria-label="Library">
                  <Library />
                  <span className="hidden md:inline">Library</span>
                  <ChevronDown className="opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-[27rem] p-1.5">
                {libraryItems}
              </DropdownMenuContent>
            </DropdownMenu>
            <Button
              variant="ghost"
              size="sm"
              className="gap-1.5"
              aria-label="Share and import"
              onClick={onOpenShare}
            >
              <FileJson />
              <span className="hidden md:inline">Share</span>
            </Button>
          </div>

          <Button
            variant="ghost"
            size="icon"
            className="size-10 sm:size-11 lg:hidden"
            aria-label="Share and import"
            onClick={onOpenShare}
          >
            <FileJson />
          </Button>
          <SoundPanel />
          <span className="inline-flex [&>button]:size-10 sm:[&>button]:size-11 lg:[&>button]:size-9">
            <ThemeToggle />
          </span>
        </div>
      </div>
    </header>
  )
}
