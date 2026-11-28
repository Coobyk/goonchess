import { useState } from 'react'
import { toast } from 'sonner'
import { Library, Save, Trash2 } from 'lucide-react'
import { useAppStore } from '@/store/useAppStore'
import { Button } from './ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog'
import { Input } from './ui/input'
import { Label } from './ui/label'
import { Separator } from './ui/separator'

function SaveVariantForm({
  initialName,
  onSave,
}: {
  initialName: string
  onSave: (name: string) => void
}) {
  const [name, setName] = useState(initialName)

  return (
    <form
      className="flex flex-col gap-2 sm:flex-row sm:items-end"
      onSubmit={(event) => {
        event.preventDefault()
        onSave(name.trim() || initialName)
      }}
    >
      <div className="flex-1 space-y-1.5">
        <Label htmlFor="save-name">Save current variant as</Label>
        <Input
          id="save-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={initialName}
          enterKeyHint="done"
          autoComplete="off"
        />
      </div>
      <Button type="submit" className="min-h-11 w-full sm:w-auto">
        <Save /> Save
      </Button>
    </form>
  )
}

export function LibraryDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const variant = useAppStore((s) => s.variant)
  const library = useAppStore((s) => s.library)
  const addCurrentToLibrary = useAppStore((s) => s.addCurrentToLibrary)
  const loadFromLibrary = useAppStore((s) => s.loadFromLibrary)
  const deleteFromLibrary = useAppStore((s) => s.deleteFromLibrary)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Library className="size-4" /> Variant library
          </DialogTitle>
          <DialogDescription>
            Saved locally in this browser. Export a variant if you want to move it elsewhere.
          </DialogDescription>
        </DialogHeader>

        {/* The dialog stays mounted between opens, so the field follows whichever
            variant is showing when it next appears. */}
        <SaveVariantForm
          key={open ? `open:${variant.name}` : 'closed'}
          initialName={variant.name}
          onSave={(name) => {
            addCurrentToLibrary(name)
            toast.success('Saved to library')
          }}
        />

        <Separator />

        <div className="scroll-region max-h-[45dvh] overflow-y-auto pr-1 sm:pr-3">
          {library.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Nothing saved yet. Build something and save it here.
            </p>
          ) : (
            <div className="space-y-2">
              {library.map((entry) => (
                <div key={entry.id} className="rounded-lg border p-3">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{entry.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {entry.variant.board.width}×{entry.variant.board.height} ·{' '}
                        {entry.variant.pieceTypes.length} pieces ·{' '}
                        {new Date(entry.updatedAt).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        variant="secondary"
                        className="min-h-11 flex-1 sm:flex-none"
                        onClick={() => {
                          loadFromLibrary(entry.id)
                          toast.success(`Loaded ${entry.name}`)
                          onOpenChange(false)
                        }}
                      >
                        Load
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-11 shrink-0 text-destructive"
                        onClick={() => deleteFromLibrary(entry.id)}
                        aria-label={`Delete ${entry.name}`}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
