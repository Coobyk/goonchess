import './engine-polyfills.mjs'
import {
  ALL8,
  DIAG,
  KNIGHT,
  ORTH,
  TEMPLATES,
  blankVariant,
  leaper,
  slider,
} from '../src/engine/templates'
import {
  applyMove,
  controlledTeamId,
  createInitialState,
  dropOptions,
  getLegalMoves,
  isInCheck,
  rollRandomPieces,
  staggerPass,
} from '../src/engine/rules'
import { DICE_SIDES, intentMatches } from '../src/engine/types'
import { searchBestMove } from '../src/engine/ai/search'
import { toGcn } from '../src/lib/gcn'

const parse = (json) => JSON.parse(json)
const out = (value) => JSON.stringify(value)

function templateById(id) {
  return TEMPLATES.find((template) => template.id === id) ?? TEMPLATES[0]
}

function legalMoveFor(state, wanted) {
  const controlled = controlledTeamId(state.variant, state.turn)
  if (!wanted.drop) {
    const limbo = Object.values(state.pieces).find((piece) =>
      piece.team === controlled && piece.displaced?.x === wanted.from.x && piece.displaced?.y === wanted.from.y,
    )
    if (!limbo) {
      const id = state.board[wanted.from.y]?.[wanted.from.x]
      const inst = id ? state.pieces[id] : undefined
      if (!inst || inst.team !== controlled) return null
    }
  }
  const pool = wanted.drop
    ? dropOptions(state, controlled).map((option) => option.move)
    : getLegalMoves(state, wanted.from.x, wanted.from.y)
  return pool.find((move) => intentMatches(move, wanted)) ?? null
}

function vectorSet(name) {
  if (name === 'orth') return ORTH
  if (name === 'diag') return DIAG
  if (name === 'knight') return KNIGHT
  if (name === 'forward') return [{ x: 0, y: -1 }]
  if (name === 'pawnCapture') return [{ x: -1, y: -1 }, { x: 1, y: -1 }]
  return ALL8
}

function patternFor(spec, capture = false) {
  const movement = capture ? spec.captureMovement || spec.movement : spec.movement
  const vectors = vectorSet(movement)
  const stepLike = movement === 'king' || movement === 'knight' || movement === 'forward' || movement === 'pawnCapture'
  if (stepLike) return [leaper(vectors)]
  return [slider(vectors, spec.range ?? 0)]
}

function finish(state) {
  return {
    state,
    check: isInCheck(state, state.turn),
    lastRecord: state.moveHistory[state.moveHistory.length - 1] ?? null,
  }
}

globalThis.GoonIOS = {
  templates() {
    return out(TEMPLATES.map(({ id, name, description }) => ({ id, name, description })))
  },

  createGame(templateId) {
    const template = templateById(templateId)
    let variant = template.build()
    if (template.freshSetup) variant = template.freshSetup(variant)
    return out(finish(createInitialState(variant)))
  },

  blankVariant(width, height) {
    return out(blankVariant(width, height))
  },

  makePiece(specJson) {
    const spec = parse(specJson)
    const move = patternFor(spec)
    const capture = spec.captureMovement === 'same' || !spec.captureMovement ? [] : patternFor(spec, true)
    if (spec.pawnCharge) {
      const charge = slider([{ x: 0, y: -1 }], 2)
      charge.firstMoveOnly = true
      move.push(charge)
    }
    const piece = {
      id: spec.id,
      name: spec.name,
      icon: spec.icon ?? 'custom',
      symbol: spec.symbol ?? spec.name.slice(0, 1),
      value: spec.value ?? 1,
      move,
      capture,
      flags: {
        jump: !!spec.flags?.jump,
        mustCapture: !!spec.flags?.mustCapture,
        uncapturable: !!spec.flags?.uncapturable,
        royal: !!spec.flags?.royal,
        movesOnce: !!spec.flags?.movesOnce,
        mirror: spec.flags?.mirror !== false,
        enPassant: !!spec.flags?.enPassant,
        dice: !!spec.flags?.dice,
        random: !!spec.flags?.random,
        predator: !!spec.flags?.predator,
      },
      effects: [],
      promotion: null,
    }
    return out(piece)
  },

  createCustomGame(variantJson) {
    return out(finish(createInitialState(parse(variantJson))))
  },

  exportGcn(stateJson) {
    return toGcn(parse(stateJson))
  },

  legalMoves(stateJson, x, y) {
    return out(getLegalMoves(parse(stateJson), x, y))
  },

  dropMoves(stateJson, typeId) {
    const state = parse(stateJson)
    const controlled = controlledTeamId(state.variant, state.turn)
    const moves = dropOptions(state, controlled)
      .map((option) => option.move)
      .filter((move) => !typeId || move.drop?.typeId === typeId)
    return out(moves)
  },

  passMove(stateJson) {
    return out(staggerPass(parse(stateJson)) ?? null)
  },

  rollDice(stateJson, pieceId) {
    const state = parse(stateJson)
    const value = 1 + Math.floor(Math.random() * DICE_SIDES)
    return out(finish({ ...state, roll: { pieceId, value } }))
  },

  applyMove(stateJson, moveJson) {
    const state = parse(stateJson)
    const move = parse(moveJson)
    const next = applyMove(state, move, { san: true })
    return out(finish(rollRandomPieces(next, move.pieceId)))
  },

  botMove(stateJson, level, seed, timeBudgetMs) {
    const state = parse(stateJson)
    const result = searchBestMove(state, {
      team: state.turn,
      level,
      seed,
      timeBudgetMs: timeBudgetMs || undefined,
    })
    const move = result.move ? legalMoveFor(state, result.move) : null
    return out({
      move,
      score: result.score,
      depth: result.depth,
      elapsedMs: result.elapsedMs,
      book: !!result.book,
    })
  },
}
