import { useContext } from 'react'
import { SAN_LETTERS, type PieceType } from '@/engine/types'
import { SmoothBoardPiecesContext } from '@/lib/boardPieceRendering'
import { RAINBOW, SHAPE_OF_ICON, artToUri, rainbowUri } from '@/lib/pieceArt'
import { BossAssembly } from './BossAssembly'
import { PixelatedImage } from './PixelatedImage'

export function PieceGlyph({
  piece,
  teamIndex,
  size = 40,
  muted = false,
  lives,
  staggered = false,
  hit = false,
  contained = false,
  smooth,
}: {
  piece?: PieceType | null
  teamIndex: number
  size?: number
  muted?: boolean
  lives?: number
  staggered?: boolean
  hit?: boolean
  /** Keep oversized presentations (like Boss) scaled inside the `size × size` box for thumbnails & chips. */
  contained?: boolean
  smooth?: boolean
}) {
  const smoothOnBoard = useContext(SmoothBoardPiecesContext)
  const smoothImage = smooth ?? smoothOnBoard
  if (!piece) return null
  const code = SAN_LETTERS[piece.icon]
  // A random piece is drawn in the colours of a rainbow: it changes its kind
  // after every move, and it says so.
  const light = teamIndex === 0
  const shape = piece.flags?.random ? SHAPE_OF_ICON[piece.icon] : undefined
  // The boss towers over the other pieces: 4.5 squares wide on a roomy desktop
  // board, but scaled down smoothly as squares shrink — at phone sizes a
  // 4.5-square piece would swallow half of an 8×8 board and the plates around
  // it, so it settles near 2.3 squares instead: still a monster, still legible.
  const bossScale = 2.3 + Math.min(1, Math.max(0, (size - 34) / 16)) * 2.2
  const glyph = piece.presentation === 'boss' ? (
    <BossAssembly
      size={contained ? size : (size / 0.78) * bossScale}
      lives={lives ?? piece.lives ?? 1}
      maxLives={piece.lives ?? 1}
      staggered={staggered}
      hit={hit}
    />
  ) : shape ? (
    <PixelatedImage
      src={rainbowUri(shape, light)}
      alt={piece.name}
      width={size}
      height={size}
      draggable={false}
      smooth={smoothImage}
      style={{ display: 'block', width: size, height: size }}
    />
  ) : piece.flags?.random ? (
    // A letter on a rainbow.
    <span
      style={{
        fontSize: size * 0.82,
        lineHeight: 1,
        fontWeight: 700,
        backgroundImage: `linear-gradient(-45deg, ${RAINBOW.join(', ')})`,
        backgroundSize: '200% 200%',
        animation: 'rainbow-slide 3.6s linear infinite',
        WebkitBackgroundClip: 'text',
        backgroundClip: 'text',
        color: 'transparent',
      }}
    >
      {piece.symbol || piece.name.slice(0, 1)}
    </span>
  ) : piece.images?.[teamIndex] ? (
    // A piece with a picture of its own, one for each side.
    <PixelatedImage
      src={piece.images[teamIndex]!}
      alt={piece.name}
      width={size}
      height={size}
      draggable={false}
      smooth={smoothImage}
      style={{
        display: 'block',
        width: size,
        height: size,
        objectFit: 'contain',
      }}
    />
  ) : piece.art && piece.art.length ? (
    // A piece that was drawn in the composer.
    <PixelatedImage
      src={artToUri(piece.art, teamIndex === 0)}
      alt={piece.name}
      width={size}
      height={size}
      draggable={false}
      smooth={smoothImage}
      style={{ display: 'block', width: size, height: size }}
    />
  ) : piece.icon !== 'custom' && code ? (
    <PixelatedImage
      src={`/pieces/cburnett/${teamIndex === 0 ? 'w' : 'b'}${code}.svg`}
      alt={piece.name}
      width={size}
      height={size}
      draggable={false}
      smooth={smoothImage}
      style={{ display: 'block', width: size, height: size }}
    />
  ) : (
    <span
      style={{
        fontSize: size * 0.82,
        lineHeight: 1,
        fontWeight: 600,
        color: teamIndex === 0 ? '#f8fafc' : '#111827',
      }}
    >
      {piece.symbol || piece.name.slice(0, 1)}
    </span>
  )

  return (
    <span
      className={
        contained
          ? 'pointer-events-none relative flex items-center justify-center overflow-hidden'
          : 'pointer-events-none relative flex items-center justify-center'
      }
      style={{
        width: size,
        height: size,
        opacity: muted ? 0.7 : 1,
        filter: 'drop-shadow(0 2px 2px rgba(0,0,0,0.45))',
      }}
    >
      {glyph}
    </span>
  )
}
