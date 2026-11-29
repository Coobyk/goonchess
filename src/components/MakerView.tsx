import { useState } from 'react'
import { Eye, LayoutGrid, ListTree, Redo2, Settings2, Swords, Undo2 } from 'lucide-react'
import { TerrainSwatch } from './TerrainOverlay'
import { useAppStore } from '@/store/useAppStore'
import { MAKER_TABS, type MakerTab } from '@/lib/router'
import { MakerBoard } from './MakerBoard'
import { BoardTab } from './BoardTab'
import { PiecesTab } from './PiecesTab'
import { SetupTab } from './SetupTab'
import { RulesTab } from './RulesTab'
import { Badge } from './ui/badge'
import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetHeader,
  BottomSheetTitle,
} from './ui/bottom-sheet'
import { Button } from './ui/button'
import { Card, CardContent, CardHeader, CardTitle } from './ui/card'
import { Separator } from './ui/separator'
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs'

const TAB_META: Record<MakerTab, { label: string; icon: typeof LayoutGrid }> = {
  board: { label: 'Board', icon: LayoutGrid },
  pieces: { label: 'Pieces', icon: ListTree },
  setup: { label: 'Setup', icon: Settings2 },
  rules: { label: 'Rules', icon: Swords },
}
const TABS = MAKER_TABS.map((id) => ({ id, ...TAB_META[id] }))

function TerrainLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-muted-foreground">
      <span className="flex items-center gap-1">
        <TerrainSwatch terrain="wall" /> wall
      </span>
      <span className="flex items-center gap-1">
        <TerrainSwatch terrain="void" /> void
      </span>
      <span className="flex items-center gap-1">
        <TerrainSwatch terrain="portal" /> portal
      </span>
      <span className="flex items-center gap-1">
        <TerrainSwatch terrain="oneway" className="font-mono text-[8px] text-cyan-100">1→</TerrainSwatch>
        one-way
      </span>
    </div>
  )
}

export function MakerView() {
  const makerTab = useAppStore((s) => s.makerTab)
  const setMakerTab = useAppStore((s) => s.setMakerTab)
  const variant = useAppStore((s) => s.variant)
  const undoVariant = useAppStore((s) => s.undoVariant)
  const redoVariant = useAppStore((s) => s.redoVariant)
  const canUndoVariant = useAppStore((s) => s.variantHistory.length > 0)
  const canRedoVariant = useAppStore((s) => s.variantFuture.length > 0)
  const brush = useAppStore((s) => s.brush)
  const portalPending = useAppStore((s) => s.portalPending)
  const [previewOpen, setPreviewOpen] = useState(false)

  const brushLabel = (() => {
    if (brush.mode === 'erase') return 'Eraser'
    if (brush.mode === 'piece') {
      const pt = variant.pieceTypes.find((p) => p.id === brush.typeId)
      const team = variant.teams.find((t) => t.id === brush.team)
      return pt ? `Placing ${team?.name} ${pt.name}` : 'Pick a piece'
    }
    if (brush.terrain === 'portal' || brush.terrain === 'oneway') {
      return portalPending ? 'Tap the destination square' : `Linking a ${brush.terrain}`
    }
    return `Painting ${brush.terrain}`
  })()

  const boardFirst = makerTab === 'board' || makerTab === 'setup'
  const previewTab = makerTab === 'pieces' || makerTab === 'rules'
  const boardSize = `${variant.board.width}×${variant.board.height}`

  return (
    <div className="grid min-w-0 max-w-full gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(20rem,28rem)]">
      <Tabs
        value={makerTab}
        onValueChange={(v) => setMakerTab(v as MakerTab)}
        className="min-w-0 max-w-full"
      >
        <div className="flex min-w-0 max-w-full flex-col gap-2 xl:flex-row xl:items-center">
          <div className="flex min-w-0 items-center justify-between gap-2 xl:hidden">
            <div className="flex min-w-0 items-center gap-2">
              <span className="min-w-0 truncate text-sm font-semibold">{variant.name}</span>
              <Badge variant="secondary" className="shrink-0 font-mono text-[10px]">
                {boardSize}
              </Badge>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {previewTab && (
                <Button
                  variant="outline"
                  size="icon"
                  className="lg:size-10"
                  aria-label="Preview board"
                  onClick={() => setPreviewOpen(true)}
                >
                  <Eye />
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                className="lg:size-10"
                aria-label="Undo the last change"
                disabled={!canUndoVariant}
                onClick={undoVariant}
              >
                <Undo2 />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="lg:size-10"
                aria-label="Redo the last undone change"
                disabled={!canRedoVariant}
                onClick={redoVariant}
              >
                <Redo2 />
              </Button>
            </div>
          </div>

          <TabsList className="scrollbar-none grid h-11 w-full grid-cols-4 overflow-hidden p-0 xl:flex xl:h-9 xl:w-auto xl:min-w-0 xl:flex-1 xl:justify-start xl:overflow-x-auto xl:p-[3px]">
            {TABS.map((t) => (
              <TabsTrigger key={t.id} value={t.id} className="min-h-11 min-w-0 px-1.5 sm:px-3 xl:flex-none">
                <t.icon />
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
          <div className="hidden shrink-0 items-center gap-1 xl:flex">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Undo the last change"
              disabled={!canUndoVariant}
              onClick={undoVariant}
            >
              <Undo2 />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Redo the last undone change"
              disabled={!canRedoVariant}
              onClick={redoVariant}
            >
              <Redo2 />
            </Button>
          </div>
        </div>

        {boardFirst && (
          <div className="mt-3 min-w-0 max-w-full space-y-2 xl:hidden">
            <MakerBoard interactive />
            <p className="truncate text-xs leading-4 text-muted-foreground" aria-live="polite">
              {brushLabel}
            </p>
          </div>
        )}

        <TabsContent value="board" className="mt-3 min-w-0 max-w-full overflow-x-hidden sm:mt-4">
          <BoardTab />
        </TabsContent>
        <TabsContent value="pieces" className="mt-3 min-w-0 max-w-full overflow-x-hidden sm:mt-4">
          <PiecesTab />
        </TabsContent>
        <TabsContent value="setup" className="mt-3 min-w-0 max-w-full overflow-x-hidden sm:mt-4">
          <SetupTab />
        </TabsContent>
        <TabsContent value="rules" className="mt-3 min-w-0 max-w-full overflow-x-hidden sm:mt-4">
          <RulesTab />
        </TabsContent>
      </Tabs>

      <aside className="hidden h-fit min-w-0 space-y-4 xl:sticky xl:top-20 xl:block">
        <Card className="py-4">
          <CardHeader className="px-4">
            <CardTitle className="flex items-center justify-between gap-2 text-sm">
              <span className="truncate">{variant.name}</span>
              <Badge variant="secondary" className="shrink-0 font-mono text-[10px]">
                {boardSize}
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 px-4">
            <MakerBoard interactive={boardFirst} />
            <Separator />
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-muted-foreground">{brushLabel}</span>
              <Button size="sm" variant="ghost" onClick={() => setMakerTab('rules')}>
                Rules
              </Button>
            </div>
            <TerrainLegend />
          </CardContent>
        </Card>
      </aside>

      <BottomSheet open={previewOpen} onOpenChange={setPreviewOpen}>
        <BottomSheetContent>
          <BottomSheetHeader>
            <BottomSheetTitle>Board preview</BottomSheetTitle>
            <BottomSheetDescription>
              A compact read-only preview while editing pieces and rules.
            </BottomSheetDescription>
          </BottomSheetHeader>
          <div className="space-y-3">
            <MakerBoard interactive={false} />
            <div className="flex items-center justify-between gap-2">
              <Badge variant="secondary" className="min-w-0 shrink truncate">
                {variant.name}
              </Badge>
              <Badge variant="outline" className="shrink-0 font-mono text-[10px]">
                {boardSize}
              </Badge>
            </div>
            <TerrainLegend />
          </div>
        </BottomSheetContent>
      </BottomSheet>
    </div>
  )
}
