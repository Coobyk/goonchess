import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { ClipboardType, Copy, Download, FileJson, FileText, Link2, Loader2, Upload, Users } from 'lucide-react'
import { useAppStore } from '@/store/useAppStore'
import { captchaMessage } from '@/lib/captcha'
import { ApiError } from '@/lib/online'
import { copyText } from '@/lib/clipboard'
import { fileNameFor } from '@/lib/image'
import { gameToHash, variantToHash } from '@/lib/encoding'
import { fromFen, toFen } from '@/lib/fen'
import { fromPgn, toPgn } from '@/lib/pgn'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog'
import { Textarea } from './ui/textarea'
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs'
import { Label } from './ui/label'
import { ToggleGroup, ToggleGroupItem } from './ui/toggle-group'

export function ShareDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const variant = useAppStore((s) => s.variant)
  const game = useAppStore((s) => s.game)
  const exportVariant = useAppStore((s) => s.exportVariant)
  const importVariant = useAppStore((s) => s.importVariant)
  const loadVariantIntoMaker = useAppStore((s) => s.loadVariantIntoMaker)
  const startOnlineGame = useAppStore((s) => s.startOnlineGame)
  const loadPosition = useAppStore((s) => s.loadPosition)
  const setView = useAppStore((s) => s.setView)
  const [importText, setImportText] = useState('')
  const [fenText, setFenText] = useState('')
  const [pgnText, setPgnText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [fenError, setFenError] = useState<string | null>(null)
  const [pgnError, setPgnError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [playError, setPlayError] = useState<string | null>(null)
  /** Which side the link's creator plays, as a seat index or 'random'. */
  const [seatChoice, setSeatChoice] = useState('random')
  const twoTeams = variant.teams.length === 2

  const json = exportVariant()
  const url = useMemo(
    () => `${window.location.origin}${window.location.pathname}${variantToHash(variant)}`,
    [variant],
  )

  const copy = (text: string, label: string) => copyText(text, label)

  const createGame = async () => {
    setPlayError(null)
    setCreating(true)
    try {
      const created = await startOnlineGame(
        seatChoice === 'random' ? 'random' : Number(seatChoice),
      )
      // The link is the whole invitation, so it goes to the clipboard before
      // the dialog closes. A browser that refuses still has the copy button on
      // the bar above the board.
      const wrote = await copyText(`${window.location.origin}${created.path}`, 'Game link')
      if (!wrote) toast.info('Send it to whoever you want to play.')
      onOpenChange(false)
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === 'bad_variant') {
        const details = cause.details.length ? cause.details.join('; ') : cause.message
        setPlayError(`This variant cannot be played online: ${details}`)
      } else {
        const code = cause instanceof ApiError
          ? cause.code
          : cause instanceof Error
            ? cause.message
            : 'unknown'
        setPlayError(captchaMessage(code))
      }
    } finally {
      setCreating(false)
    }
  }

  const download = () => {
    const blob = new Blob([json], { type: 'application/json' })
    const href = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = href
    a.download = fileNameFor(variant.name, 'json')
    a.click()
    URL.revokeObjectURL(href)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileJson className="size-4" /> Share &amp; import
          </DialogTitle>
        </DialogHeader>

        <Tabs defaultValue="link">
          <div className="w-full justify-start overflow-x-auto scrollbar-none">
            <TabsList className="justify-start" style={{ width: 'max-content', minWidth: '100%' }}>
              <TabsTrigger value="online" className="flex-none shrink-0 px-3 pointer-coarse:min-h-11">
                <Users /> Play online
              </TabsTrigger>
              <TabsTrigger value="link" className="flex-none shrink-0 px-3 pointer-coarse:min-h-11">
                <Link2 /> Link
              </TabsTrigger>
              <TabsTrigger value="json" className="flex-none shrink-0 px-3 pointer-coarse:min-h-11">
                <FileJson /> JSON
              </TabsTrigger>
              <TabsTrigger value="import" className="flex-none shrink-0 px-3 pointer-coarse:min-h-11">
                <Upload /> Import
              </TabsTrigger>
              <TabsTrigger value="fen" className="flex-none shrink-0 px-3 pointer-coarse:min-h-11">
                <ClipboardType /> FEN
              </TabsTrigger>
              <TabsTrigger value="pgn" className="flex-none shrink-0 px-3 pointer-coarse:min-h-11">
                <FileText /> PGN
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="online" className="space-y-3 pt-3">
            <p className="text-sm text-muted-foreground">
              The first person to open it becomes the opponent; everyone after that can watch.
            </p>
            {twoTeams && (
              <div className="space-y-2">
                <Label className="text-sm">You play</Label>
                <ToggleGroup
                  type="single"
                  className="w-full"
                  value={seatChoice}
                  onValueChange={(value) => value && setSeatChoice(value)}
                >
                  <ToggleGroupItem value="random" className="flex-1 py-1 px-2">
                    Random
                  </ToggleGroupItem>
                  {variant.teams.map((team, index) => (
                    <ToggleGroupItem key={team.id} value={String(index)} className="flex-1 py-1 px-2">
                      {team.name}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
            )}
            {playError && <p className="text-destructive text-sm">{playError}</p>}
            <Button className="min-h-11 w-full sm:w-auto" onClick={createGame} disabled={creating || !twoTeams}>
              {creating ? <Loader2 className="animate-spin" /> : <Users />}
              {creating ? 'Making a link…' : 'Create a game link'}
            </Button>
          </TabsContent>

          <TabsContent value="link" className="space-y-3 pt-3">
            <Label>Shareable link</Label>
            <Textarea
              readOnly
              value={url}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="h-24 max-h-[34dvh] font-mono"
            />
            <div className="flex flex-wrap gap-2">
              <Button className="min-h-11 w-full sm:w-auto" onClick={() => copy(url, 'Link')}>
                <Copy /> Copy link
              </Button>
              <Button variant="outline" onClick={() => copy(json, 'JSON')}>
                <Copy /> Copy JSON
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Anyone opening the link gets this exact variant. The whole thing is packed and
              deflated into <span className="font-mono">{url.length}</span> characters.
            </p>
          </TabsContent>

          <TabsContent value="json" className="space-y-3 pt-3">
            <Label>Variant JSON</Label>
            <Textarea
              readOnly
              value={json}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="h-48 max-h-[34dvh] font-mono"
            />
            <div className="flex flex-wrap gap-2">
              <Button className="min-h-11 w-full sm:w-auto" onClick={() => copy(json, 'JSON')}>
                <Copy /> Copy JSON
              </Button>
              <Button variant="outline" onClick={download}>
                <Download /> Download file
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="import" className="space-y-3 pt-3">
            <Label htmlFor="import-json">Paste variant JSON</Label>
            <Textarea
              id="import-json"
              value={importText}
              onChange={(e) => {
                setImportText(e.target.value)
                setError(null)
              }}
              placeholder='{ "schema": 1, "name": "My variant", ... }'
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="h-48 max-h-[34dvh] font-mono"
            />
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button
              className="min-h-11 w-full sm:w-auto"
              onClick={() => {
                const result = importVariant(importText)
                if (!result.ok) {
                  setError(result.error ?? 'Import failed')
                  return
                }
                toast.success('Variant imported')
                setImportText('')
                onOpenChange(false)
              }}
            >
              <Upload /> Import variant
            </Button>
          </TabsContent>
          <TabsContent value="fen" className="space-y-3 pt-3">
            <Label htmlFor="fen-input">Paste a FEN</Label>
            <Textarea
              id="fen-input"
              value={fenText}
              onChange={(e) => {
                setFenText(e.target.value)
                setFenError(null)
              }}
              placeholder="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="h-24 max-h-[34dvh] font-mono"
            />
            {fenError && <p className="text-sm text-destructive">{fenError}</p>}
            <div className="flex flex-wrap gap-2">
              <Button
                className="min-h-11 w-full sm:w-auto"
                onClick={() => {
                  const result = fromFen(fenText)
                  if (!result) {
                    setFenError('That does not look like a FEN.')
                    return
                  }
                  loadVariantIntoMaker(result.variant)
                  toast.success('Position imported')
                  setFenText('')
                  onOpenChange(false)
                }}
              >
                <Upload /> Import position
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  const fen = toFen(game)
                  if (!fen) {
                    setFenError('This variant cannot be written as FEN.')
                    return
                  }
                  setFenText(fen)
                }}
              >
                Use the current position
              </Button>
            </div>
            <p className="text-muted-foreground text-xs">
              A FEN describes a standard chess position. It is imported as a classic variant that you
              can then edit in the Maker.
            </p>
          </TabsContent>
          <TabsContent value="pgn" className="space-y-3 pt-3">
            <Label htmlFor="pgn-input">Paste a PGN</Label>
            <Textarea
              id="pgn-input"
              value={pgnText}
              onChange={(e) => {
                setPgnText(e.target.value)
                setPgnError(null)
              }}
              placeholder={'[Event "Casual game"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5'}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="h-32 max-h-[34dvh] font-mono"
            />
            {pgnError && <p className="text-sm text-destructive">{pgnError}</p>}
            <div className="flex flex-wrap gap-2">
              <Button
                className="min-h-11 w-full sm:w-auto"
                onClick={() => {
                  // The game is replayed on this variant when it can be, and
                  // on classic chess when it cannot.
                  const result = fromPgn(pgnText, variant) ?? fromPgn(pgnText)
                  if (!result) {
                    setPgnError('Those moves cannot be played out as written.')
                    return
                  }
                  // The states the sheet passed through become the game's
                  // history, so the move list and graph can be stepped through.
                  loadPosition(result.game, result.states)
                  // And the game goes into the URL, so a reload plays it again.
                  try {
                    history.replaceState(
                      null,
                      '',
                      window.location.pathname + window.location.search + gameToHash(result.game),
                    )
                  } catch {
                    /* history is unavailable in some embedded contexts */
                  }
                  setView('play')
                  toast.success('Game imported')
                  setPgnText('')
                  setPgnError(null)
                  onOpenChange(false)
                }}
              >
                <Upload /> Import game
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setPgnText(toPgn(game))
                  setPgnError(null)
                }}
              >
                Use the current game
              </Button>
            </div>
            <p className="text-muted-foreground text-xs">
              A PGN is a whole game written as a score sheet. It is replayed move by move — on this
              variant when the moves fit it, on classic chess otherwise — and lands on the board
              ready to step through.
            </p>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
