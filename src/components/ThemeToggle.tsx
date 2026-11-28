import { Moon, Sun } from 'lucide-react'
import { useAppStore } from '@/store/useAppStore'
import { Button } from './ui/button'

export function ThemeToggle() {
  const theme = useAppStore((s) => s.theme)
  const setTheme = useAppStore((s) => s.setTheme)

  return (
    <Button
      variant="ghost"
      size="icon"
      className="pointer-coarse:size-11"
      aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
      onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
    >
      {theme === 'dark' ? <Sun /> : <Moon />}
    </Button>
  )
}
