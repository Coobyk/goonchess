import { useState, type CSSProperties, type ReactNode } from 'react'
import { TURN_MS, shortestRotation } from '@/lib/moveAnimation'

function normalizeTurn(orientation: number): number {
  return ((Math.round(orientation) % 8) + 8) % 8
}

interface TurnState {
  degrees: number
  lastTarget: number
  transitionDelay: number
  instant: boolean
}

/**
 * A piece that rotates smoothly instead of snapping. The rendered angle is
 * cumulative: every change — a post-move turn, the 180° seat flip — is merged
 * into a single target and the piece glides there along the shorter arc, so
 * two rotations due at once read as one continuous motion.
 */
export function TurningPiece({
  orientation = 0,
  initialOrientation,
  baseRotation = 0,
  delay = 0,
  instant = false,
  className = 'inline-flex',
  children,
}: {
  orientation?: number
  initialOrientation?: number
  baseRotation?: number
  delay?: number
  instant?: boolean
  className?: string
  children: ReactNode
}) {
  const target = baseRotation + normalizeTurn(orientation) * 45
  const start = baseRotation + normalizeTurn(initialOrientation ?? orientation) * 45
  const initialRotation = initialOrientation === undefined ? 0 : shortestRotation(start, target)
  const compositorTurn = initialOrientation !== undefined && initialRotation !== 0
  const [turn, setTurn] = useState<TurnState>(() => ({
    degrees: start,
    lastTarget: target,
    transitionDelay: delay,
    instant,
  }))

  if (!compositorTurn && turn.lastTarget !== target) {
    const rotation = shortestRotation(turn.degrees, target)
    setTurn({
      degrees: turn.degrees + rotation,
      lastTarget: target,
      transitionDelay: delay,
      instant,
    })
  }

  if (compositorTurn) {
    const end = start + initialRotation
    return (
      <span
        className={`${className} piece-turn`}
        style={
          {
            '--turn-from': `${start}deg`,
            '--turn-to': `${end}deg`,
            '--turn-duration': `${TURN_MS}ms`,
            '--turn-delay': `${delay}ms`,
            transform: `rotate(${end}deg)`,
          } as CSSProperties
        }
      >
        {children}
      </span>
    )
  }

  return (
    <span
      className={className}
      style={{
        transform: `rotate(${turn.degrees}deg)`,
        transition: turn.instant
          ? 'none'
          : `transform ${TURN_MS}ms cubic-bezier(0.22, 1, 0.36, 1) ${turn.transitionDelay}ms`,
      }}
    >
      {children}
    </span>
  )
}
