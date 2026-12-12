import { loadSoundEnabled, saveSoundEnabled } from './persist'

export type SoundName =
  | 'move'
  | 'capture'
  | 'check'
  | 'promote'
  | 'explosion'
  | 'win'
  | 'draw'

export const VOLUME: Record<SoundName, number> = {
  move: 0.5,
  capture: 0.6,
  check: 0.55,
  promote: 0.55,
  explosion: 0.7,
  win: 0.7,
  draw: 0.45,
}

const POOL_SIZE = 4

interface SoundPool {
  nodes: HTMLAudioElement[]
  next: number
}

let enabled = loadSoundEnabled()
const pools = new Map<SoundName, SoundPool>()

export function soundUrl(name: SoundName) {
  return `/sounds/default/${name}.mp3`
}

function createElement(name: SoundName) {
  const audio = new Audio()
  audio.preload = 'auto'
  audio.src = soundUrl(name)
  return audio
}

function poolFor(name: SoundName) {
  let pool = pools.get(name)
  if (!pool) {
    pool = { nodes: [createElement(name)], next: 0 }
    pools.set(name, pool)
  }
  return pool
}

/** Load the default sounds so the first move can play right away. */
export function preloadSounds() {
  if (typeof window === 'undefined') return
  for (const name of Object.keys(VOLUME) as SoundName[]) poolFor(name)
}

export function setSoundEnabled(value: boolean) {
  enabled = value
  saveSoundEnabled(value)
  if (value) preloadSounds()
}

/**
 * Fire-and-forget playback. A small ring per sound lets simultaneous effects
 * overlap without spawning an unbounded number of media elements.
 */
export function playSound(name: SoundName) {
  if (!enabled || typeof window === 'undefined') return
  try {
    const pool = poolFor(name)
    let index = -1
    for (let i = 0; i < pool.nodes.length; i++) {
      const candidate = (pool.next + i) % pool.nodes.length
      if (pool.nodes[candidate].paused || pool.nodes[candidate].ended) {
        index = candidate
        break
      }
    }
    if (index < 0 && pool.nodes.length < POOL_SIZE) {
      pool.nodes.push(createElement(name))
      index = pool.nodes.length - 1
    }
    if (index < 0) index = pool.next
    pool.next = (index + 1) % pool.nodes.length

    const node = pool.nodes[index]
    node.pause()
    node.currentTime = 0
    node.volume = VOLUME[name]
    const played = node.play()
    if (played) played.catch(() => {})
  } catch {
    /* Audio unavailable or blocked before a user gesture. */
  }
}
