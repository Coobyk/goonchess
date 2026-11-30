import { loadSoundEnabled, saveSoundEnabled } from './persist'
import { DEFAULT_PACK, findPack, SOUND_PACKS } from './soundPacks'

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
let packId = DEFAULT_PACK
/** Keyed by pack and sound, so every pack stays downloaded across a switch. */
const pools = new Map<string, SoundPool>()

function createElement(pack: string, name: SoundName) {
  const audio = new Audio()
  audio.preload = 'auto'
  audio.src = `${findPack(pack).dir}/${name}.mp3`
  return audio
}

function poolFor(pack: string, name: SoundName) {
  const key = `${pack}/${name}`
  let pool = pools.get(key)
  if (!pool) {
    pool = { nodes: [createElement(pack, name)], next: 0 }
    pools.set(key, pool)
  }
  return pool
}

function elementFor(pack: string, name: SoundName) {
  return poolFor(pack, name).nodes[0]
}

/** Swaps the sound pack. Every pack is already downloaded, so this is instant. */
export function setSoundPack(id: string) {
  if (id === packId) return
  packId = id
  preloadSounds()
}

/**
 * Download every sound of every pack. Called once when the app opens, so a
 * fresh session with an empty cache still plays the very first move at once.
 */
export function preloadSounds() {
  if (typeof window === 'undefined') return
  for (const pack of SOUND_PACKS) {
    for (const name of Object.keys(VOLUME) as SoundName[]) elementFor(pack.id, name)
  }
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
    const pool = poolFor(packId, name)
    let index = -1
    for (let i = 0; i < pool.nodes.length; i++) {
      const candidate = (pool.next + i) % pool.nodes.length
      if (pool.nodes[candidate].paused || pool.nodes[candidate].ended) {
        index = candidate
        break
      }
    }
    if (index < 0 && pool.nodes.length < POOL_SIZE) {
      pool.nodes.push(createElement(packId, name))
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
