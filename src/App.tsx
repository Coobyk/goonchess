import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { AppHeader } from './components/AppHeader'
import { LibraryDialog } from './components/LibraryDialog'
import { MobileNav } from './components/MobileNav'
import { PixelDitherEdge } from './components/PixelDitherEdge'
import { PlayView } from './components/PlayView'
import { ShareDialog } from './components/ShareDialog'
import { VariantsSheet } from './components/VariantsSheet'
import { Toaster } from './components/ui/sonner'
import { TooltipProvider } from './components/ui/tooltip'
import { useMediaQuery } from './lib/mediaQuery'
import { pathFor, replaceRoute, routeFromLocation } from './lib/router'
import { useAppStore } from './store/useAppStore'
import { watchFinishedGames } from './lib/archiveWatcher'

const MakerView = lazy(() =>
  import('./components/MakerView').then((module) => ({ default: module.MakerView })),
)
const RulebookView = lazy(() =>
  import('./components/RulebookView').then((module) => ({ default: module.RulebookView })),
)

class RouteErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" className="mx-auto max-w-md py-12 text-center">
        <p className="font-medium">This page could not be loaded.</p>
        <p className="text-muted-foreground mt-2 text-sm">
          The site may have been updated while this tab was open.
        </p>
        <button
          type="button"
          className="bg-primary text-primary-foreground mt-4 rounded-md px-4 py-2 text-sm font-medium"
          onClick={() => window.location.reload()}
        >
          Reload
        </button>
      </div>
    )
  }
}

function RouteLoadingFallback() {
  return (
    <div role="status" className="text-muted-foreground py-12 text-center text-sm">
      Loading…
    </div>
  )
}

const buildDate = new Date(__BUILD_TIME__)
const buildTimeLabel = buildDate.toISOString().slice(0, 19).replace('T', ' ')
const ago = (() => {
  const s = Math.max(0, Math.floor((Date.now() - buildDate.getTime()) / 1000))
  if (s < 60) return `${s}s ago`
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  if (s < 2592000) return `${Math.floor(s / 86400)}d ago`
  if (s < 31536000) return `${Math.floor(s / 2592000)}mo ago`
  return `${Math.floor(s / 31536000)}y ago`
})()

export default function App() {
  const view = useAppStore((s) => s.view)
  const theme = useAppStore((s) => s.theme)
  const [variantsOpen, setVariantsOpen] = useState(false)
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const isDesktop = useMediaQuery('(min-width: 1024px)')

  useEffect(() => {
    const sync = () => useAppStore.getState().applyRoute(routeFromLocation())
    window.addEventListener('popstate', sync)

    // Unknown or non-canonical paths get rewritten to a real route.
    const route = routeFromLocation()
    useAppStore.getState().applyRoute(route)
    const canonical = route.shareId ? `/s/${route.shareId}` : pathFor(route.view, route.makerTab, route.gameCode)
    if (window.location.pathname !== canonical && !route.shareId) {
      replaceRoute(route.view, route.makerTab, route.gameCode)
    }

    return () => window.removeEventListener('popstate', sync)
  }, [])

  useEffect(() => watchFinishedGames(), [])

  return (
    <TooltipProvider>
      <div className="edge-top" aria-hidden="true" />
      <div className="edge-bottom" aria-hidden="true" />
      <div className="flex min-h-dvh flex-col">
        <AppHeader
          onOpenVariants={() => setVariantsOpen(true)}
          onOpenLibrary={() => setLibraryOpen(true)}
          onOpenShare={() => setShareOpen(true)}
        />
        <main className="mx-auto w-full max-w-[1500px] flex-1 px-2.5 py-2.5 sm:px-4 sm:py-4 lg:px-8 lg:py-6">
          <RouteErrorBoundary>
            <Suspense fallback={<RouteLoadingFallback />}>
              {view === 'play' ? <PlayView /> : view === 'maker' ? <MakerView /> : <RulebookView />}
            </Suspense>
          </RouteErrorBoundary>
        </main>
        <footer className="relative overflow-hidden border-t-2 border-[color:var(--pixel-edge)] bg-background/90">
          <PixelDitherEdge edge="top" />
          <div className="text-muted-foreground mx-auto flex w-full max-w-[1500px] flex-col items-center justify-center gap-x-4 gap-y-2 px-4 pt-4 pb-[calc(4rem_+_env(safe-area-inset-bottom,0px))] text-center text-xs sm:flex-row sm:justify-between sm:text-left lg:px-8 lg:pb-4">
            <span>
              Goonchess · built by{' '}
              <a
                href="https://coobyk.com"
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-9 items-center px-1 underline decoration-border underline-offset-4 hover:text-foreground"
              >
                Coobyk
              </a>
            </span>
            <span className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 font-mono sm:justify-end">
              <span>
                built{' '}
                <time dateTime={__BUILD_TIME__} title={new Date(__BUILD_TIME__).toUTCString()}>
                  {buildTimeLabel}
                </time>
              </span>
              {__BUILD_COMMIT__ !== 'unknown' && (
                <>
                  <a
                    href={`https://github.com/Coobyk/goonchess/commit/${__BUILD_COMMIT__}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-9 items-center px-1 underline decoration-border underline-offset-4 hover:text-foreground"
                  >
                    commit {__BUILD_COMMIT__.slice(0, 7)}
                  </a>
                  <span>({ago})</span>
                </>
              )}
            </span>
          </div>
        </footer>
        <MobileNav variantsOpen={variantsOpen} onOpenVariants={() => setVariantsOpen(true)} />
        <VariantsSheet
          open={variantsOpen}
          onOpenChange={setVariantsOpen}
          onOpenLibrary={() => setLibraryOpen(true)}
        />
        <LibraryDialog open={libraryOpen} onOpenChange={setLibraryOpen} />
        <ShareDialog open={shareOpen} onOpenChange={setShareOpen} />
        <Toaster
          theme={theme}
          position={isDesktop ? 'bottom-right' : 'bottom-center'}
          swipeDirections={['bottom', 'right', 'left']}
          offset={
            isDesktop
              ? undefined
              : { bottom: 'calc(4.5rem + env(safe-area-inset-bottom, 0px))' }
          }
          mobileOffset={{ bottom: 'calc(4.5rem + env(safe-area-inset-bottom, 0px))' }}
          toastOptions={{ className: 'text-sm' }}
          closeButton
          richColors
        />
      </div>
    </TooltipProvider>
  )
}
