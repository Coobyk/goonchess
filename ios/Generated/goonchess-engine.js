(() => {
  var __defProp = Object.defineProperty;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

  // src/engine/types.ts
  var DICE_SIDES = 6;
  var PASS_SQUARE = { x: -2, y: -2 };
  var SAN_LETTERS = {
    king: "K",
    queen: "Q",
    rook: "R",
    bishop: "B",
    knight: "N",
    pawn: "P"
  };
  var PIECE_ICON_LABELS = {
    king: "King",
    queen: "Queen",
    rook: "Rook",
    bishop: "Bishop",
    knight: "Knight",
    pawn: "Pawn",
    custom: "Letter / Symbol"
  };
  var PIECE_ICONS = Object.entries(PIECE_ICON_LABELS).map(([id, label]) => ({ id, label }));
  function intentMatches(move, intent) {
    if (intent.to && (move.to.x !== intent.to.x || move.to.y !== intent.to.y)) return false;
    if (intent.finalTo && (move.finalTo.x !== intent.finalTo.x || move.finalTo.y !== intent.finalTo.y))
      return false;
    if (intent.pieceId !== void 0 && move.pieceId !== intent.pieceId) return false;
    if (intent.drop && move.drop?.typeId !== intent.drop.typeId) return false;
    return true;
  }
  function defaultPieceFlags(partial) {
    return {
      jump: false,
      mustCapture: false,
      uncapturable: false,
      royal: false,
      movesOnce: false,
      mirror: true,
      enPassant: false,
      dice: false,
      random: false,
      predator: false,
      ...partial
    };
  }

  // src/engine/repetition.ts
  function positionKey(state) {
    const { variant } = state;
    const teamIndex = new Map(variant.teams.map((t, i) => [t.id, i]));
    const typeIndex = new Map(variant.pieceTypes.map((p, i) => [p.id, i]));
    const rows = [];
    for (let y = 0; y < state.board.length; y++) {
      let row = "";
      for (let x = 0; x < state.board[y].length; x++) {
        const id = state.board[y][x];
        if (!id) {
          row += "..";
          continue;
        }
        const inst = state.pieces[id];
        const team = teamIndex.get(inst.team) ?? 0;
        const type = typeIndex.get(inst.typeId) ?? 0;
        row += `${team.toString(36).padStart(2, "0")}${type.toString(36).padStart(2, "0")}`;
      }
      rows.push(row);
    }
    const ep = enPassantRight(state);
    const lives = state.board.flat().filter((id) => !!id).map((id) => state.pieces[id].lives ?? state.pieceTypes[state.pieces[id].typeId]?.lives ?? 1);
    const parts = [
      rows.join("/"),
      teamIndex.get(state.turn) ?? 0,
      castlingRights(state),
      ep ? `${ep.x},${ep.y}` : "-"
    ];
    if (variant.pieceTypes.some((p) => (p.lives ?? 1) > 1)) parts.push(lives.join(","));
    const staggered = state.board.flat().map((id) => id && state.pieces[id].staggered ? state.pieces[id].staggerRecovered ? "2" : "1" : "0").join("");
    if (/[12]/.test(staggered)) parts.push(`stagger:${staggered}`);
    const limbo = Object.values(state.pieces).filter((p) => p.displaced).map((p) => `${typeIndex.get(p.typeId) ?? 0},${teamIndex.get(p.team) ?? 0},${p.displaced.x},${p.displaced.y},${p.lives ?? 1},${p.staggered ? p.staggerRecovered ? "2" : "1" : "0"}`).sort();
    if (limbo.length) parts.push(`limbo:${limbo.join(";")}`);
    if (variant.rules?.includes("turning")) {
      parts.push(state.board.flat().map((id) => id ? (state.pieces[id].orientation ?? 0).toString(8) : ".").join(""));
    }
    if (state.checks) {
      parts.push(variant.teams.map((team) => state.checks?.[team.id] ?? 0).join(","));
    }
    if (state.hands) {
      parts.push(
        variant.teams.map((team) => {
          const hand = state.hands?.[team.id];
          if (!hand) return "";
          return variant.pieceTypes.map((piece, i) => ({ i, count: hand[piece.id] ?? 0 })).filter((entry) => entry.count > 0).map((entry) => `${entry.i.toString(36)}x${entry.count.toString(36)}`).join(",");
        }).join("/")
      );
    }
    return parts.join("|");
  }
  function castlingRights(state) {
    const { variant } = state;
    const out2 = [];
    for (const team of variant.teams) {
      const home = team.id === variant.teams[0]?.id ? variant.board.height - 1 : 0;
      let kingHome = false;
      const rooks = [];
      for (const id in state.pieces) {
        const inst = state.pieces[id];
        if (inst.team !== team.id || inst.hasMoved) continue;
        const piece = state.pieceTypes[inst.typeId];
        const at = findSquare(state, id);
        if (!at || at.y !== home) continue;
        if (piece?.icon === "king") kingHome = true;
        if (piece?.icon === "rook") rooks.push(at.x);
      }
      if (!kingHome || rooks.length < 2) continue;
      const upper = team.id === variant.teams[0]?.id;
      if (Math.min(...rooks) < variant.board.width / 2) out2.push(upper ? "Q" : "q");
      if (Math.max(...rooks) >= variant.board.width / 2) out2.push(upper ? "K" : "k");
    }
    return "KQkq".split("").filter((c) => out2.includes(c)).join("") || "-";
  }
  function previousMove(state) {
    return state.moveHistory[state.moveHistory.length - 1]?.move ?? state.priorMove ?? null;
  }
  function enPassantRight(state) {
    const last = previousMove(state);
    if (!last) return null;
    const dx = last.finalTo.x - last.from.x;
    const dy = last.finalTo.y - last.from.y;
    if (Math.abs(dx) + Math.abs(dy) !== 2 || dx !== 0 && dy !== 0) return null;
    const jumped = state.pieces[last.pieceId];
    const jumpedPiece = jumped ? state.pieceTypes[jumped.typeId] : void 0;
    if (!jumpedPiece?.flags.enPassant || jumpedPiece.flags.uncapturable) return null;
    const skipped = { x: last.from.x + dx / 2, y: last.from.y + dy / 2 };
    if (state.board[skipped.y]?.[skipped.x]) return null;
    for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const id = state.board[last.finalTo.y + oy]?.[last.finalTo.x + ox];
      if (!id) continue;
      const inst = state.pieces[id];
      if (inst.team !== state.turn) continue;
      if (state.pieceTypes[inst.typeId]?.flags.enPassant) return skipped;
    }
    return null;
  }
  function findSquare(state, pieceId) {
    for (let y = 0; y < state.board.length; y++) {
      const x = state.board[y].indexOf(pieceId);
      if (x >= 0) return { x, y };
    }
    return null;
  }
  function countPosition(state, key) {
    let count = state.positionCounts ? state.positionCounts[key] ?? 0 : state.startKey === key ? 1 : 0;
    for (const record of state.moveHistory) {
      if (record.positionKey === key) count += 1;
    }
    return count;
  }
  function moveKey(move) {
    return `${move.from.x},${move.from.y}->${move.finalTo.x},${move.finalTo.y}`;
  }

  // src/engine/rand.ts
  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a = a + 1831565813 >>> 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  var nextSeed = (seed) => Math.imul(seed, 1664525) + 1013904223 >>> 0;

  // src/engine/rules.ts
  var uid = () => Math.random().toString(36).slice(2, 10);
  function inBounds(board, x, y) {
    return x >= 0 && y >= 0 && x < board.width && y < board.height;
  }
  var geometryCache = /* @__PURE__ */ new WeakMap();
  function geometryFor(variant) {
    const cached = geometryCache.get(variant);
    if (cached) return cached;
    const { width, height } = variant.board;
    const tiles = new Array(width * height).fill(null);
    const blocking = new Uint8Array(width * height);
    const portal = new Int32Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const index = y * width + x;
        const tile = variant.board.tiles[y]?.[x] ?? null;
        tiles[index] = tile;
        if (!tile) {
          blocking[index] = 1;
          portal[index] = -1;
          continue;
        }
        blocking[index] = tile.terrain === "void" || tile.terrain === "wall" ? 1 : 0;
        if (tile.terrain === "portal" || tile.terrain === "oneway") {
          const dest = tile.target ?? { x: width - 1 - x, y: height - 1 - y };
          portal[index] = dest.x >= 0 && dest.y >= 0 && dest.x < width && dest.y < height ? dest.y * width + dest.x : -1;
          continue;
        }
        portal[index] = index;
      }
    }
    const geometry = { width, height, tiles, blocking, portal, forward: forwardOf(variant) };
    geometryCache.set(variant, geometry);
    return geometry;
  }
  function forwardOf(variant) {
    const forward = {};
    for (const team of variant.teams) forward[team.id] = team.forward;
    return forward;
  }
  function controlledTeamId(variant, actor) {
    if (!variant.rules?.includes("puppet") || variant.teams.length < 2) return actor;
    const index = variant.teams.findIndex((team) => team.id === actor);
    if (index < 0) return actor;
    return variant.teams[(index + 1) % variant.teams.length].id;
  }
  function tileAt(variant, x, y) {
    const geo = geometryFor(variant);
    if (x < 0 || y < 0 || x >= geo.width || y >= geo.height) return null;
    return geo.tiles[y * geo.width + x];
  }
  function teamById(variant, id) {
    return variant.teams.find((t) => t.id === id);
  }
  function squareName(variant, x, y) {
    const file = String.fromCharCode(97 + x);
    const rank = variant.board.height - y;
    return `${file}${rank}`;
  }
  function isBlocking(tile) {
    return !tile || tile.terrain === "void" || tile.terrain === "wall";
  }
  function orient(piece, forward, v, orientation = 0) {
    const mirrored = piece.flags.mirror && forward === "down" ? { x: v.x, y: -v.y } : v;
    const steps = (Math.round(orientation) % 8 + 8) % 8;
    if (!steps) return mirrored;
    const angle = steps * Math.PI / 4;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const rx = mirrored.x * cos - mirrored.y * sin;
    const ry = mirrored.x * sin + mirrored.y * cos;
    const ax = Math.abs(mirrored.x);
    const ay = Math.abs(mirrored.y);
    if (steps % 2 === 1 && (ax === 2 && ay === 1 || ax === 1 && ay === 2)) {
      return { x: Math.sign(rx) * 2, y: Math.sign(ry) * 2 };
    }
    return { x: Math.round(rx), y: Math.round(ry) };
  }
  function createInitialState(variant) {
    const board = Array.from(
      { length: variant.board.height },
      () => Array.from({ length: variant.board.width }, () => null)
    );
    const pieces = {};
    const pieceTypes = {};
    for (const pt of variant.pieceTypes) pieceTypes[pt.id] = pt;
    for (const s of variant.setup) {
      const pt = pieceTypes[s.typeId];
      if (!pt) continue;
      if (!variant.teams.some((t) => t.id === s.team)) continue;
      if (!inBounds(variant.board, s.x, s.y)) continue;
      if (board[s.y][s.x] !== null) continue;
      const id = `${s.typeId}|${s.team}|${s.x},${s.y}`;
      pieces[id] = { id, typeId: s.typeId, team: s.team, hasMoved: false, lives: pt.lives ?? 1 };
      board[s.y][s.x] = id;
    }
    const scores = {};
    for (const t of variant.teams) scores[t.id] = 0;
    const state = {
      variant,
      board,
      pieces,
      pieceTypes,
      turn: variant.teams[0]?.id ?? "white",
      moveHistory: [],
      captured: [],
      winner: null,
      scores,
      status: "active",
      // The rolls of the random pieces start from the seed of the variant, so a
      // game can be rebuilt and played out the same way.
      randomSeed: variant.randomSeed ?? 1
    };
    if (variant.winConditions.some((w) => w.kind === "threeCheck")) {
      state.checks = {};
      for (const team of variant.teams) state.checks[team.id] = 0;
    }
    if (variant.rules?.includes("crazyhouse")) {
      state.hands = {};
      for (const team of variant.teams) state.hands[team.id] = {};
    }
    state.startKey = positionKey(state);
    return state;
  }
  function totalPly(state) {
    return (state.plyOffset ?? 0) + state.moveHistory.length;
  }
  function dicePattern(patterns, roll) {
    const list = patterns.filter(Boolean);
    if (!list.length) return [];
    const index = ((Math.max(1, roll) - 1) % list.length + list.length) % list.length;
    return [list[index]];
  }
  var scratchBuffers = [];
  var scratchDepth = 0;
  function takeScratch(size) {
    const depth = scratchDepth++;
    let buf = scratchBuffers[depth];
    if (!buf || buf.length < size) {
      buf = new Uint8Array(size);
      scratchBuffers[depth] = buf;
    }
    buf.fill(0, 0, size);
    return buf;
  }
  function giveScratch() {
    scratchDepth -= 1;
  }
  function movesFor(state, x, y) {
    const { width, height } = state.variant.board;
    const seen = takeScratch(width * height);
    const moves = generateMoves(state, x, y, seen);
    giveScratch();
    return moves;
  }
  function generateMoves(state, x, y, seen) {
    const { variant } = state;
    const geo = geometryFor(variant);
    const atomic2 = variant.rules?.includes("atomic");
    const hypergamy = variant.rules?.includes("hypergamy");
    const pieceId = state.board[y]?.[x];
    if (!pieceId) return [];
    const inst = state.pieces[pieceId];
    if (!inst) return [];
    const piece = state.pieceTypes[inst.typeId];
    if (!piece) return [];
    if (piece.flags.movesOnce && inst.hasMoved) return [];
    const moves = [];
    const from = { x, y };
    const promoOptions = (piece.promotion?.typeIds ?? []).filter((id) => !!state.pieceTypes[id]);
    const forward = geo.forward[inst.team] ?? "up";
    const farRank = forward === "down" ? geo.height - 1 : 0;
    const push = (tx, ty, mode, allowCapture) => {
      if (tx < 0 || ty < 0 || tx >= geo.width || ty >= geo.height) return;
      const index = ty * geo.width + tx;
      if (geo.blocking[index]) return;
      const finalIndex = geo.portal[index];
      if (finalIndex < 0) return;
      const fx = finalIndex % geo.width;
      const fy = finalIndex / geo.width | 0;
      if (geo.blocking[finalIndex]) return;
      const occupant = state.board[fy][fx];
      if (seen[finalIndex]) return;
      const promotion = promoOptions.length && fy === farRank ? promoOptions : void 0;
      if (occupant === null) {
        if (mode === "capture") return;
        seen[finalIndex] = 1;
        const finalTo2 = { x: fx, y: fy };
        moves.push({
          from,
          to: fx === tx && fy === ty ? finalTo2 : { x: tx, y: ty },
          pieceId,
          effects: piece.effects,
          finalTo: finalTo2,
          promotionOptions: promotion,
          roll: piece.flags.dice ? roll : void 0
        });
        return;
      }
      const occInst = state.pieces[occupant];
      if (!occInst) return;
      if (occInst.team === inst.team) return;
      if (!allowCapture && mode === "move") return;
      const occPiece = state.pieceTypes[occInst.typeId];
      if (occPiece?.flags.uncapturable) return;
      if (hypergamy && occPiece) {
        if (!occPiece.flags.royal && occPiece.value < piece.value) return;
      }
      if (atomic2 && piece.flags.royal && ((occInst.lives ?? occPiece?.lives ?? 1) <= 1 || piece.effects.some((e) => e.kind === "swap"))) return;
      seen[finalIndex] = 1;
      const finalTo = { x: fx, y: fy };
      moves.push({
        from,
        to: fx === tx && fy === ty ? finalTo : { x: tx, y: ty },
        pieceId,
        capturedId: occupant,
        effects: piece.effects,
        finalTo,
        promotionOptions: promotion,
        roll: piece.flags.dice ? roll : void 0
      });
    };
    const roll = piece.flags.dice ? state.roll?.pieceId === pieceId ? state.roll.value : 1 : 0;
    const run = (patterns, mode, allowCapture) => {
      const list = piece.flags.dice ? dicePattern(patterns, roll) : patterns;
      for (const pattern of list) {
        if (pattern.firstMoveOnly && inst.hasMoved) continue;
        for (const raw of pattern.vectors) {
          const v = orient(piece, forward, raw, inst.orientation ?? 0);
          if (pattern.kind === "leaper") {
            push(x + v.x, y + v.y, mode, allowCapture);
            continue;
          }
          const max = pattern.maxRange > 0 ? pattern.maxRange : Math.max(variant.board.width, variant.board.height);
          const dashing = !!pattern.firstMoveOnly && (inst.orientation ?? 0) % 8 !== 0;
          for (let step = 1; step <= max; step++) {
            const tx = x + v.x * step;
            const ty = y + v.y * step;
            if (tx < 0 || ty < 0 || tx >= geo.width || ty >= geo.height) break;
            const index = ty * geo.width + tx;
            if (geo.blocking[index]) break;
            const tile = geo.tiles[index];
            const isPortal = tile?.terrain === "portal" || tile?.terrain === "oneway";
            const finalIndex = geo.portal[index];
            if (finalIndex < 0) {
              if (!piece.flags.jump) break;
              continue;
            }
            const occupant = state.board[finalIndex / geo.width | 0][finalIndex % geo.width];
            push(tx, ty, mode, allowCapture);
            if (isPortal && !piece.flags.jump) break;
            if (occupant !== null && !piece.flags.jump && !dashing) break;
          }
        }
      }
    };
    const hasCapturePattern = piece.capture.length > 0;
    run(piece.move, "move", !hasCapturePattern);
    if (hasCapturePattern) run(piece.capture, "capture", true);
    if (piece.flags.enPassant) {
      const enPassant = enPassantMove(state, x, y, inst, piece, seen, forward);
      if (enPassant) moves.push(enPassant);
    }
    if (piece.flags.royal) {
      const castles = castlingMoves(state, x, y, inst, piece);
      if (castles.length) {
        const landing = new Set(castles.map((c) => `${c.finalTo.x},${c.finalTo.y}`));
        const rest = moves.filter((m) => !landing.has(`${m.finalTo.x},${m.finalTo.y}`));
        moves.length = 0;
        moves.push(...rest, ...castles);
      }
    }
    if (inst.staggered) return moves.filter((m) => !m.capturedId);
    if (piece.flags.mustCapture) return moves.filter((m) => !!m.capturedId);
    return moves;
  }
  function castlingMoves(state, x, y, inst, piece) {
    if (inst.hasMoved) return [];
    const geo = geometryFor(state.variant);
    const width = geo.width;
    if (width < 4) return [];
    if (state.variant.rules?.includes("noCastle")) return [];
    if (geo.tiles[y * width + x]?.terrain !== "normal") return [];
    const moves = [];
    for (const dir of [-1, 1]) {
      const kingToX = dir === 1 ? width - 2 : 2;
      const rookToX = dir === 1 ? width - 3 : 3;
      let rookId = null;
      let rookFromX = x;
      for (let scan = x + dir; scan >= 0 && scan < width; scan += dir) {
        const tile = geo.tiles[y * width + scan];
        if (tile?.terrain !== "normal") break;
        const occupant = state.board[y][scan];
        if (!occupant) continue;
        const rook = state.pieces[occupant];
        const rookPiece = rook ? state.pieceTypes[rook.typeId] : null;
        if (rook && rook.team === inst.team && !rook.hasMoved && rookPiece?.icon === "rook") {
          rookId = occupant;
          rookFromX = scan;
        }
        break;
      }
      if (!rookId) continue;
      if (!spanIsClear(state, y, x, kingToX, inst.id, rookId)) continue;
      if (!spanIsClear(state, y, rookFromX, rookToX, inst.id, rookId)) continue;
      const finalTo = { x: kingToX, y };
      moves.push({
        from: { x, y },
        to: finalTo,
        pieceId: inst.id,
        effects: piece.effects,
        finalTo,
        castle: {
          rookId,
          rookFrom: { x: rookFromX, y },
          rookTo: { x: rookToX, y },
          dir
        }
      });
    }
    return moves;
  }
  function spanIsClear(state, y, from, to, kingId, rookId) {
    const geo = geometryFor(state.variant);
    const lo = Math.min(from, to);
    const hi = Math.max(from, to);
    for (let scan = lo; scan <= hi; scan++) {
      if (scan === from) continue;
      const occupant = state.board[y][scan];
      if (occupant) {
        if (occupant !== kingId && occupant !== rookId) return false;
        continue;
      }
      if (geo.tiles[y * geo.width + scan]?.terrain !== "normal") return false;
    }
    return true;
  }
  function enPassantMove(state, x, y, inst, piece, seen, forward) {
    const previous = previousMove(state);
    if (!previous) return null;
    const jumped = state.pieces[previous.pieceId];
    if (!jumped || jumped.team === inst.team) return null;
    const jumpedPiece = state.pieceTypes[jumped.typeId];
    if (!jumpedPiece?.flags.enPassant || jumpedPiece.flags.uncapturable) return null;
    if (state.variant.rules?.includes("hypergamy")) {
      if (!jumpedPiece.flags.royal && jumpedPiece.value < piece.value) return null;
    }
    const dx = previous.finalTo.x - previous.from.x;
    const dy = previous.finalTo.y - previous.from.y;
    if (Math.abs(dx) + Math.abs(dy) !== 2 || dx !== 0 && dy !== 0) return null;
    const skipped = { x: previous.from.x + dx / 2, y: previous.from.y + dy / 2 };
    if (Math.abs(previous.finalTo.x - x) + Math.abs(previous.finalTo.y - y) !== 1) return null;
    if (state.board[skipped.y]?.[skipped.x] !== null) return null;
    if (seen[skipped.y * state.variant.board.width + skipped.x]) return null;
    const patterns = piece.capture.length > 0 ? piece.capture : piece.move;
    const attacksIt = patterns.some(
      (pattern) => pattern.vectors.some((raw) => {
        const v = orient(piece, forward, raw, inst.orientation ?? 0);
        return x + v.x === skipped.x && y + v.y === skipped.y;
      })
    );
    if (!attacksIt) return null;
    return {
      from: { x, y },
      to: skipped,
      pieceId: inst.id,
      capturedId: previous.pieceId,
      capturedAt: { ...previous.finalTo },
      effects: piece.effects,
      finalTo: skipped
    };
  }
  function isInCheck(state, teamId) {
    const royalIds = /* @__PURE__ */ new Set();
    const enemies = [];
    for (let y = 0; y < state.board.length; y++) {
      const row = state.board[y];
      for (let x = 0; x < row.length; x++) {
        const id = row[x];
        if (!id) continue;
        const inst = state.pieces[id];
        if (!inst) continue;
        if (inst.team === teamId) {
          if (state.pieceTypes[inst.typeId]?.flags.royal) royalIds.add(id);
          continue;
        }
        enemies.push({ id, at: { x, y } });
      }
    }
    if (royalIds.size === 0) return false;
    for (const enemy of enemies) {
      for (const m of movesFor(state, enemy.at.x, enemy.at.y)) {
        if (!m.capturedId) continue;
        if (royalIds.has(m.capturedId)) return true;
      }
    }
    return false;
  }
  function queenFindsKing(state, teamId) {
    for (let y = 0; y < state.board.length; y++) {
      for (let x = 0; x < state.board[y].length; x++) {
        const id = state.board[y][x];
        if (!id) continue;
        const inst = state.pieces[id];
        if (!inst || inst.team === teamId) continue;
        if (state.pieceTypes[inst.typeId]?.icon !== "queen") continue;
        for (const m of movesFor(state, x, y)) {
          const prey = m.capturedId ? state.pieces[m.capturedId] : void 0;
          if (prey?.team === teamId && state.pieceTypes[prey.typeId]?.flags.royal) {
            return true;
          }
        }
      }
    }
    return false;
  }
  function findPiece(state, pieceId) {
    for (let y = 0; y < state.board.length; y++) {
      for (let x = 0; x < state.board[y].length; x++) {
        if (state.board[y][x] === pieceId) return { x, y };
      }
    }
    return null;
  }
  function teamHasPieces(state, teamId) {
    for (const id in state.pieces) {
      if (state.pieces[id].team === teamId) return true;
    }
    return false;
  }
  function teamHasRoyal(state, teamId) {
    for (const id in state.pieces) {
      const inst = state.pieces[id];
      if (inst.team !== teamId) continue;
      if (state.pieceTypes[inst.typeId]?.flags.royal) return true;
    }
    return false;
  }
  function wonByBlast(before, after, mover) {
    for (const team of before.variant.teams) {
      if (team.id === mover) continue;
      if (teamHasRoyal(before, team.id) && !teamHasRoyal(after, team.id)) return true;
    }
    return false;
  }
  function captureIsForced(state, teamId) {
    if (!state.variant.rules?.includes("forcedCapture")) return false;
    for (let y = 0; y < state.board.length; y++) {
      const row = state.board[y];
      for (let x = 0; x < row.length; x++) {
        const id = row[x];
        if (!id) continue;
        const inst = state.pieces[id];
        if (!inst || inst.team !== teamId) continue;
        if (movesFor(state, x, y).some((m) => !!m.capturedId)) return true;
      }
    }
    return false;
  }
  function isPredatorPrey(piece) {
    return piece?.icon === "pawn" || piece?.icon === "knight" || piece?.icon === "bishop";
  }
  function predatorKey(move) {
    return `${move.pieceId}|${move.from.x},${move.from.y}|${move.finalTo.x},${move.finalTo.y}|${move.capturedId ?? ""}`;
  }
  function predatorForcedCaptures(state, teamId) {
    if (!state.variant.rules?.includes("predator")) return null;
    let forced = null;
    for (let y = 0; y < state.board.length; y++) {
      const row = state.board[y];
      for (let x = 0; x < row.length; x++) {
        const id = row[x];
        if (!id) continue;
        const inst = state.pieces[id];
        if (!inst || inst.team !== teamId) continue;
        if (!state.pieceTypes[inst.typeId]?.flags.predator) continue;
        for (const move of movesFor(state, x, y)) {
          if (!move.capturedId) continue;
          const victim = state.pieces[move.capturedId];
          if (!victim) continue;
          if (!isPredatorPrey(state.pieceTypes[victim.typeId])) continue;
          forced ?? (forced = []);
          forced.push(move);
        }
      }
    }
    return forced;
  }
  function rollRandomPieces(state, exceptPieceId) {
    const variant = state.variant;
    const randomPieces = Object.keys(state.pieces).filter((id) => {
      const type = state.pieceTypes[state.pieces[id].typeId];
      return !!type?.flags.random && !type.flags.royal;
    });
    if (!randomPieces.length) return state;
    const pool = variant.pieceTypes.filter((type) => !type.flags.royal);
    if (!pool.length) return state;
    let seed = (state.randomSeed ?? variant.randomSeed ?? 1) >>> 0;
    const roll = () => {
      seed = nextSeed(seed);
      return seed / 4294967296;
    };
    const pieceTypes = { ...state.pieceTypes };
    const pieces = { ...state.pieces };
    for (const id of randomPieces) {
      if (id === exceptPieceId) continue;
      const inst = pieces[id];
      const pick = pool[Math.floor(roll() * pool.length)];
      if (!pick) continue;
      const typeId = `r|${id}`;
      pieceTypes[typeId] = { ...pick, id: typeId, flags: { ...pick.flags, random: true } };
      pieces[id] = { ...inst, typeId };
    }
    return { ...state, pieceTypes, pieces, randomSeed: seed };
  }
  function turnPieces(state) {
    if (!state.variant.rules?.includes("turning")) return;
    const ids = Object.keys(state.pieces).sort();
    if (!ids.length) return;
    let seed = (state.randomSeed ?? state.variant.randomSeed ?? 1) >>> 0;
    const pieces = {};
    for (const id in state.pieces) pieces[id] = state.pieces[id];
    for (const id of ids) {
      seed = nextSeed(seed);
      const roll = mulberry32(seed)();
      const delta = roll < 1 / 3 ? -1 : roll < 2 / 3 ? 1 : 0;
      if (!delta) continue;
      const inst = pieces[id];
      pieces[id] = {
        ...inst,
        orientation: (((inst.orientation ?? 0) + delta) % 8 + 8) % 8
      };
    }
    state.pieces = pieces;
    state.randomSeed = seed;
  }
  function cloneState(state) {
    const pieces = {};
    for (const id in state.pieces) pieces[id] = state.pieces[id];
    return {
      ...state,
      board: state.board.map((row) => row.slice()),
      pieces,
      moveHistory: state.moveHistory.slice(),
      captured: state.captured.slice(),
      scores: { ...state.scores },
      checks: state.checks ? { ...state.checks } : state.checks,
      hands: state.hands ? Object.fromEntries(Object.entries(state.hands).map(([team, hand]) => [team, { ...hand }])) : state.hands
    };
  }
  function getLegalMoves(state, x, y) {
    if (x === PASS_SQUARE.x && y === PASS_SQUARE.y) {
      const pass = staggerPass(state);
      return pass ? [pass] : [];
    }
    const limbo = displacedPieces(state, controlledTeamId(state.variant, state.turn)).find(
      (p) => p.displaced.x === x && p.displaced.y === y
    );
    if (limbo) return legalReemergence(state, limbo).map((option) => option.move);
    return legalOptions(state, x, y).map((option) => option.move);
  }
  function takesPredator(state, move) {
    if (!move.capturedId) return false;
    const victim = state.pieces[move.capturedId];
    return !!victim && !!state.pieceTypes[victim.typeId]?.flags.predator;
  }
  function slaysPredator(state, move) {
    const mover = state.pieces[move.pieceId];
    if (!mover || !state.pieceTypes[mover.typeId]?.flags.royal) return false;
    return takesPredator(state, move);
  }
  function moveIsLegal(state, beforeTurn, move, teamId) {
    const free = takesPredator(state, move);
    const atomic2 = state.variant.rules?.includes("atomic");
    const loyalty = state.variant.rules?.includes("loyalty");
    if (isInCheck(beforeTurn, teamId) && !free && !(loyalty && queenFindsKing(beforeTurn, teamId)) && !(atomic2 && wonByBlast(state, beforeTurn, teamId))) return false;
    if (state.variant.rules?.includes("noCheck") && !free && isInCheck(beforeTurn, beforeTurn.turn)) return false;
    return true;
  }
  function applyMoveForLegality(state, move, teamId, search) {
    let beforeTurn;
    const next = applyMove(state, move, {
      compute: false,
      search,
      inspectBeforeTurn: (inspection) => {
        beforeTurn = inspection;
      }
    });
    const judging = state.variant.rules?.includes("turning") ? beforeTurn : next;
    return judging && moveIsLegal(state, judging, move, teamId) ? next : null;
  }
  function legalOptions(state, x, y) {
    const pieceId = state.board[y]?.[x];
    if (!pieceId) return [];
    const inst = state.pieces[pieceId];
    if (!inst) return [];
    const options = [];
    const forced = captureIsForced(state, inst.team);
    const predatorOnly = predatorForcedCaptures(state, inst.team);
    const predatorKeys = predatorOnly ? new Set(predatorOnly.map(predatorKey)) : null;
    for (const move of movesFor(state, x, y)) {
      if (predatorKeys) {
        if (!predatorKeys.has(predatorKey(move)) && !slaysPredator(state, move)) continue;
        options.push({ move, next: applyMove(state, move, { compute: false }) });
        continue;
      }
      if (forced && !move.capturedId) continue;
      if (!castlingIsLegal(state, move, inst)) continue;
      const next = applyMoveForLegality(state, move, inst.team, false);
      if (!next) continue;
      options.push({ move, next });
    }
    return options;
  }
  function castlingIsLegal(state, move, inst) {
    if (!move.castle) return true;
    if (isInCheck(state, inst.team)) return false;
    const step = Math.sign(move.finalTo.x - move.from.x);
    if (step === 0) return true;
    for (let x = move.from.x + step; ; x += step) {
      if (!isRoyalSafeOnSquare(state, move.pieceId, inst.team, x, move.from.y)) return false;
      if (x === move.finalTo.x) break;
    }
    return true;
  }
  function fillAttackedSquares(state, enemyTeams, out2) {
    const width = state.variant.board.width;
    for (let y = 0; y < state.board.length; y++) {
      const row = state.board[y];
      for (let x = 0; x < row.length; x++) {
        const id = row[x];
        if (!id) continue;
        const inst = state.pieces[id];
        if (!inst || !enemyTeams.has(inst.team)) continue;
        for (const move of movesFor(state, x, y)) {
          if (!move.capturedId) continue;
          out2[move.finalTo.y * width + move.finalTo.x] = 1;
        }
      }
    }
  }
  function slidesAlong(state, piece, teamId, dx, dy, orientation = 0) {
    if (piece.capture.length > 0) return true;
    for (const pattern of piece.move) {
      if (pattern.kind !== "slider") continue;
      if (pattern.firstMoveOnly) {
        const inst = Object.values(state.pieces).find((p) => p.typeId === piece.id);
        if (inst?.hasMoved) continue;
      }
      const forward = geometryFor(state.variant).forward[teamId] ?? "up";
      for (const raw of pattern.vectors) {
        const v = orient(piece, forward, raw, orientation);
        if (v.x === dx && v.y === dy || v.x === -dx && v.y === -dy) return true;
      }
    }
    return false;
  }
  function exposedSquares(state, royalAt, teamId, enemyTeams, exposed) {
    const width = state.variant.board.width;
    const directions = [
      { x: 1, y: 0 },
      { x: -1, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: -1 },
      { x: 1, y: 1 },
      { x: 1, y: -1 },
      { x: -1, y: 1 },
      { x: -1, y: -1 }
    ];
    for (const dir of directions) {
      let x = royalAt.x + dir.x;
      let y = royalAt.y + dir.y;
      let first = null;
      let firstId = null;
      let blocked = false;
      while (inBounds(state.variant.board, x, y)) {
        const tile = tileAt(state.variant, x, y);
        if (isBlocking(tile) || tile?.terrain === "portal" || tile?.terrain === "oneway") {
          blocked = true;
          break;
        }
        const occupant = state.board[y][x];
        if (occupant) {
          first = { x, y };
          firstId = occupant;
          break;
        }
        x += dir.x;
        y += dir.y;
      }
      if (blocked || !first || !firstId) continue;
      const firstInst = state.pieces[firstId];
      if (!firstInst || firstInst.team !== teamId) continue;
      let bx = first.x + dir.x;
      let by = first.y + dir.y;
      let second = null;
      let secondId = null;
      let blockedBehind = false;
      while (inBounds(state.variant.board, bx, by)) {
        const tile = tileAt(state.variant, bx, by);
        if (isBlocking(tile) || tile?.terrain === "portal" || tile?.terrain === "oneway") {
          blockedBehind = true;
          break;
        }
        const occupant = state.board[by][bx];
        if (occupant) {
          second = { x: bx, y: by };
          secondId = occupant;
          break;
        }
        bx += dir.x;
        by += dir.y;
      }
      if (blockedBehind || !second || !secondId) continue;
      const enemyInst = state.pieces[secondId];
      if (!enemyInst || !enemyTeams.has(enemyInst.team)) continue;
      const enemyPiece = state.pieceTypes[enemyInst.typeId];
      if (!enemyPiece) continue;
      if (enemyPiece.flags.movesOnce && enemyInst.hasMoved) continue;
      if (!slidesAlong(state, enemyPiece, enemyInst.team, dir.x, dir.y, enemyInst.orientation ?? 0)) continue;
      exposed[first.y * width + first.x] = 1;
    }
  }
  function needsSlowCheck(move) {
    if (move.castle) return true;
    if (move.capturedAt) return true;
    if (move.effects.length > 0) return true;
    return false;
  }
  function collectDrops(state, teamId, wantStates, search, predatorOnly) {
    const moves = [];
    const states = [];
    if (!state.variant.rules?.includes("crazyhouse")) return { moves, states };
    if (captureIsForced(state, teamId)) return { moves, states };
    const forced = predatorOnly === void 0 ? predatorForcedCaptures(state, teamId) : predatorOnly;
    if (forced && forced.length) return { moves, states };
    const hand = state.hands?.[teamId];
    if (!hand) return { moves, states };
    const width = state.variant.board.width;
    const height = state.variant.board.height;
    const noCheck = state.variant.rules?.includes("noCheck");
    const checked = isInCheck(state, teamId);
    const build = (move) => wantStates ? applyMove(state, move, { compute: false, search }) : null;
    for (const typeId in hand) {
      if ((hand[typeId] ?? 0) <= 0) continue;
      const type = state.pieceTypes[typeId];
      if (!type) continue;
      const pawn = type.icon === "pawn";
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (state.board[y][x] !== null) continue;
          if (pawn && (y === 0 || y === height - 1)) continue;
          const tile = tileAt(state.variant, x, y);
          if (tile?.terrain === "void" || tile?.terrain === "wall") continue;
          const move = {
            from: { x, y },
            to: { x, y },
            pieceId: `drop|${totalPly(state)}|${typeId}|${teamId}|${x},${y}`,
            drop: { typeId },
            effects: [],
            finalTo: { x, y }
          };
          if (!checked && !noCheck) {
            moves.push(move);
            states.push(build(move));
            continue;
          }
          const next = applyMoveForLegality(state, move, teamId, search);
          if (!next) continue;
          moves.push(move);
          states.push(wantStates ? next : null);
        }
      }
    }
    return { moves, states };
  }
  function dropOptions(state, teamId) {
    const { moves, states } = collectDrops(state, teamId, true, false);
    return moves.map((move, i) => ({ move, next: states[i] }));
  }
  function legalMovesForTeam(state, teamId, settings = {}) {
    return collectTeamMoves(state, teamId, false, settings.search ?? false).moves;
  }
  function displacedPieces(state, teamId) {
    return Object.values(state.pieces).filter((p) => p.team === teamId && p.displaced);
  }
  function reemergenceMoves(state, inst) {
    const at = inst.displaced;
    if (!at) return [];
    const probe = cloneState(state);
    probe.board[at.y][at.x] = inst.id;
    return movesFor(probe, at.x, at.y).filter(
      (m) => !m.capturedId && !m.castle && state.board[m.finalTo.y]?.[m.finalTo.x] === null
    );
  }
  function legalReemergence(state, inst, search = false) {
    const options = [];
    for (const move of reemergenceMoves(state, inst)) {
      const next = applyMoveForLegality(state, move, inst.team, search);
      if (!next) continue;
      options.push({ move, next });
    }
    return options;
  }
  function collectTeamMoves(state, teamId, wantStates, search, includePass = true) {
    const moves = [];
    const states = [];
    const inLimbo = displacedPieces(state, teamId);
    if (inLimbo.length) {
      for (const inst of inLimbo) {
        for (const option of legalReemergence(state, inst, search)) {
          moves.push(option.move);
          states.push(wantStates ? option.next : null);
        }
      }
      if (!moves.length && includePass) {
        const pass = staggerPass(state, teamId);
        if (pass) {
          moves.push(pass);
          states.push(wantStates ? applyMove(state, pass, { compute: false, search }) : null);
        }
      }
      return { moves, states };
    }
    const royals = [];
    const enemyTeams = new Set(
      state.variant.teams.filter((t) => t.id !== teamId).map((t) => t.id)
    );
    for (let y = 0; y < state.board.length; y++) {
      const row = state.board[y];
      for (let x = 0; x < row.length; x++) {
        const id = row[x];
        if (!id) continue;
        const inst = state.pieces[id];
        if (!inst || inst.team !== teamId) continue;
        if (state.pieceTypes[inst.typeId]?.flags.royal) royals.push({ id, at: { x, y } });
      }
    }
    const size = state.variant.board.width * state.variant.board.height;
    const hasLives = state.variant.pieceTypes.some((p) => (p.lives ?? 1) > 1);
    const forced = captureIsForced(state, teamId);
    const predatorOnly = predatorForcedCaptures(state, teamId);
    const predatorKeys = predatorOnly ? new Set(predatorOnly.map(predatorKey)) : null;
    const noCheck = state.variant.rules?.includes("noCheck");
    const atomic2 = state.variant.rules?.includes("atomic");
    const turning = state.variant.rules?.includes("turning");
    const royalIds = new Set(royals.map((r) => r.id));
    let inCheck = false;
    let exposed = null;
    if (!turning) {
      const attacked = takeScratch(size);
      if (enemyTeams.size) fillAttackedSquares(state, enemyTeams, attacked);
      inCheck = royals.some((r) => attacked[r.at.y * state.variant.board.width + r.at.x] > 0);
      giveScratch();
      exposed = inCheck || noCheck || atomic2 || royals.length !== 1 ? null : takeScratch(size);
      if (exposed) exposedSquares(state, royals[0].at, teamId, enemyTeams, exposed);
    }
    for (let y = 0; y < state.board.length; y++) {
      const row = state.board[y];
      for (let x = 0; x < row.length; x++) {
        const pieceId = row[x];
        if (!pieceId) continue;
        const inst = state.pieces[pieceId];
        if (!inst || inst.team !== teamId) continue;
        for (const move of movesFor(state, x, y)) {
          if (predatorKeys) {
            if (!predatorKeys.has(predatorKey(move)) && !slaysPredator(state, move)) continue;
            moves.push(move);
            states.push(wantStates ? applyMove(state, move, { compute: false, search }) : null);
            continue;
          }
          if (forced && !move.capturedId) continue;
          if (!castlingIsLegal(state, move, inst)) continue;
          const fast = !hasLives && !inCheck && exposed !== null && !exposed[move.from.y * state.variant.board.width + move.from.x] && !royalIds.has(move.pieceId) && !needsSlowCheck(move);
          if (fast) {
            moves.push(move);
            states.push(
              wantStates ? applyMove(state, move, { compute: false, search }) : null
            );
            continue;
          }
          const next = applyMoveForLegality(state, move, teamId, search);
          if (!next) continue;
          moves.push(move);
          states.push(next);
        }
      }
    }
    if (exposed) giveScratch();
    const drops = collectDrops(state, teamId, wantStates, search, predatorOnly);
    for (let i = 0; i < drops.moves.length; i++) {
      moves.push(drops.moves[i]);
      states.push(drops.states[i]);
    }
    if (!moves.length && includePass) {
      const pass = staggerPass(state, teamId);
      if (pass) {
        moves.push(pass);
        states.push(wantStates ? applyMove(state, pass, { compute: false, search }) : null);
      }
    }
    return { moves, states };
  }
  function staggerPass(state, teamId = state.turn) {
    if (state.winner || teamId !== state.turn) return;
    const staggered = Object.values(state.pieces).filter((p) => p.team === teamId && p.staggered);
    if (!staggered.length || collectTeamMoves(state, teamId, false, false, false).moves.length) return;
    if (!displacedPieces(state, teamId).length) {
      const awake = cloneState(state);
      for (const inst of staggered) {
        awake.pieces[inst.id] = { ...inst, staggered: false, staggerRecovered: false };
      }
      if (!collectTeamMoves(awake, teamId, false, false, false).moves.length) return;
    }
    return { pass: true, pieceId: "stagger-pass", from: PASS_SQUARE, to: PASS_SQUARE, finalTo: PASS_SQUARE, effects: [] };
  }
  function isRoyalSafeOnSquare(state, royalId, teamId, x, y) {
    const probe = cloneState(state);
    const from = findPiece(probe, royalId);
    if (!from) return false;
    probe.board[from.y][from.x] = null;
    probe.board[y][x] = royalId;
    return !isInCheck(probe, teamId);
  }
  function hasAnyLegalMove(state, teamId) {
    const inLimbo = displacedPieces(state, teamId);
    if (inLimbo.length) {
      for (const inst of inLimbo) {
        if (legalReemergence(state, inst).length) return true;
      }
      return !!staggerPass(state, teamId);
    }
    if (collectDrops(state, teamId, false, false).moves.length > 0) return true;
    for (let y = 0; y < state.board.length; y++) {
      for (let x = 0; x < state.board[y].length; x++) {
        const id = state.board[y][x];
        if (!id) continue;
        const inst = state.pieces[id];
        if (!inst || inst.team !== teamId) continue;
        if (getLegalMoves(state, x, y).length > 0) return true;
      }
    }
    return !!staggerPass(state, teamId);
  }
  function respawnSquare(state, predatorId) {
    const free = (x, y) => inBounds(state.variant.board, x, y) && !isBlocking(tileAt(state.variant, x, y)) && state.board[y][x] === null;
    const origin = predatorId.split("|").pop()?.split(",") ?? [];
    if (origin.length === 2) {
      const x = Number(origin[0]);
      const y = Number(origin[1]);
      if (Number.isInteger(x) && Number.isInteger(y) && free(x, y)) return { x, y };
    }
    const empties = [];
    for (let y = 0; y < state.variant.board.height; y++) {
      for (let x = 0; x < state.variant.board.width; x++) {
        if (free(x, y)) empties.push({ x, y });
      }
    }
    if (!empties.length) return null;
    let seed = (state.randomSeed ?? state.variant.randomSeed ?? 1) >>> 0;
    seed = nextSeed(seed);
    state.randomSeed = seed;
    return empties[seed % empties.length];
  }
  function applyMove(state, move, options = {}) {
    var _a;
    const next = cloneState(state);
    next.roll = void 0;
    if (move.pass) {
      for (const id of Object.keys(next.pieces)) {
        const inst2 = next.pieces[id];
        if (inst2.team === state.turn && inst2.staggered) next.pieces[id] = { ...inst2, staggerRecovered: true };
      }
      expireStagger(state, next, state.turn);
      turnPieces(next);
      return finishMove(next, {
        move,
        team: state.turn,
        notation: "pass",
        san: options.san ? "pass" : void 0
      }, options);
    }
    if (move.drop && !next.pieces[move.pieceId]) {
      const held = next.hands?.[state.turn];
      if (held) held[move.drop.typeId] = Math.max(0, (held[move.drop.typeId] ?? 0) - 1);
      next.pieces[move.pieceId] = {
        id: move.pieceId,
        typeId: move.drop.typeId,
        lives: next.pieceTypes[move.drop.typeId]?.lives ?? 1,
        team: state.turn,
        hasMoved: false
      };
    }
    const inst = next.pieces[move.pieceId];
    if (!inst) return next;
    const piece = next.pieceTypes[inst.typeId];
    if (!piece) return next;
    const touch = (id) => {
      const current = next.pieces[id];
      if (current) next.pieces[id] = { ...current };
    };
    if (inst.staggered) {
      touch(move.pieceId);
      next.pieces[move.pieceId].staggerRecovered = true;
    }
    const hasSwap = move.effects.some((e) => e.kind === "swap");
    const capturedInst = move.capturedId ? next.pieces[move.capturedId] : void 0;
    const capturedPiece = capturedInst ? next.pieceTypes[capturedInst.typeId] : void 0;
    const royalTeams = /* @__PURE__ */ new Set();
    const wounded = /* @__PURE__ */ new Set();
    const wound = (id) => {
      const victim = next.pieces[id];
      if (!victim) return false;
      const lives = victim.lives ?? next.pieceTypes[victim.typeId]?.lives ?? 1;
      if (lives <= 1) return false;
      touch(id);
      next.pieces[id].lives = lives - 1;
      next.pieces[id].staggered = true;
      delete next.pieces[id].staggerRecovered;
      wounded.add(id);
      return true;
    };
    const hit = !!(move.capturedId && capturedInst && !hasSwap && wound(move.capturedId));
    const pocketBlastVictim = (id) => {
      const victim = next.pieces[id];
      if (!next.hands || !victim || victim.team === inst.team) return;
      const pocket = next.hands[inst.team] ?? (next.hands[inst.team] = {});
      const held = victim.promotedFrom ?? victim.typeId;
      pocket[held] = (pocket[held] ?? 0) + 1;
    };
    const fx = move.finalTo.x;
    const fy = move.finalTo.y;
    if (move.capturedId && capturedInst) {
      if (hit) {
        const struckAt = move.capturedAt ?? move.finalTo;
        if (next.board[struckAt.y]?.[struckAt.x] === move.capturedId) {
          next.board[struckAt.y][struckAt.x] = null;
        }
        touch(move.capturedId);
        next.pieces[move.capturedId].displaced = { ...struckAt };
      } else if (hasSwap) {
        next.board[fy][fx] = null;
        touch(move.capturedId);
        next.pieces[move.capturedId].hasMoved = true;
      } else {
        delete next.pieces[move.capturedId];
        const capturedAt = move.capturedAt ?? move.finalTo;
        if (next.board[capturedAt.y]?.[capturedAt.x] === move.capturedId) {
          next.board[capturedAt.y][capturedAt.x] = null;
        }
        if (!options.search) {
          next.captured.push({ team: capturedInst.team, typeId: capturedInst.typeId, by: inst.team });
        }
        if (capturedPiece) {
          next.scores[inst.team] = (next.scores[inst.team] ?? 0) + capturedPiece.value;
          if (capturedPiece.flags.royal) royalTeams.add(capturedInst.team);
        }
        if (next.hands) {
          const pocket = next.hands[inst.team] ?? (next.hands[inst.team] = {});
          const held = capturedInst.promotedFrom ?? capturedInst.typeId;
          pocket[held] = (pocket[held] ?? 0) + 1;
        }
      }
    }
    {
      if (next.board[move.from.y]?.[move.from.x] === move.pieceId) {
        next.board[move.from.y][move.from.x] = null;
      }
      if (move.castle && next.board[move.castle.rookFrom.y]?.[move.castle.rookFrom.x] === move.castle.rookId) {
        next.board[move.castle.rookFrom.y][move.castle.rookFrom.x] = null;
      }
      if (next.board[fy][fx] && next.board[fy][fx] !== move.pieceId) {
        const leftover = next.board[fy][fx];
        const leftoverInst = next.pieces[leftover];
        if (leftoverInst) {
          const leftoverPiece = next.pieceTypes[leftoverInst.typeId];
          if (!options.search) {
            next.captured.push({ team: leftoverInst.team, typeId: leftoverInst.typeId, by: inst.team });
          }
          if (leftoverPiece) {
            next.scores[inst.team] = (next.scores[inst.team] ?? 0) + leftoverPiece.value;
          }
          delete next.pieces[leftover];
        }
      }
      next.board[fy][fx] = move.pieceId;
      touch(move.pieceId);
      delete next.pieces[move.pieceId].displaced;
      if (move.drop) {
        const forward = teamById(next.variant, inst.team)?.forward ?? "up";
        const secondRank = forward === "down" ? 1 : next.variant.board.height - 2;
        next.pieces[move.pieceId].hasMoved = !(piece.icon === "pawn" && fy === secondRank);
      } else {
        next.pieces[move.pieceId].hasMoved = true;
      }
      if (move.castle) {
        const { rookId, rookTo } = move.castle;
        next.board[rookTo.y][rookTo.x] = rookId;
        if (next.pieces[rookId]) {
          touch(rookId);
          next.pieces[rookId].hasMoved = true;
        }
      }
      if (hasSwap && move.capturedId) {
        next.board[move.from.y][move.from.x] = move.capturedId;
      }
    }
    const blasts = [];
    const atomic2 = next.variant.rules?.includes("atomic");
    if (atomic2 && move.capturedId && !hasSwap) {
      const victims = [];
      if (!hit && !wound(move.pieceId)) {
        if (piece.flags.royal) royalTeams.add(inst.team);
        if (next.board[fy][fx] === move.pieceId) next.board[fy][fx] = null;
        delete next.pieces[move.pieceId];
      }
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const ex = fx + dx;
          const ey = fy + dy;
          if (!inBounds(next.variant.board, ex, ey)) continue;
          const occ = next.board[ey][ex];
          if (!occ) continue;
          const oInst = next.pieces[occ];
          if (!oInst) continue;
          const oPiece = next.pieceTypes[oInst.typeId];
          if (oPiece?.icon === "pawn") continue;
          if (wound(occ)) continue;
          if (oPiece?.flags.royal) royalTeams.add(oInst.team);
          if (oInst.team !== inst.team) {
            if (!options.search) {
              next.captured.push({ team: oInst.team, typeId: oInst.typeId, by: inst.team });
            }
            if (oPiece) {
              next.scores[inst.team] = (next.scores[inst.team] ?? 0) + oPiece.value;
            }
          }
          pocketBlastVictim(occ);
          delete next.pieces[occ];
          next.board[ey][ex] = null;
          victims.push({ x: ex, y: ey });
        }
      }
      blasts.push({ x: fx, y: fy, radius: 1, victims });
    }
    for (const eff of move.effects) {
      if (eff.kind === "explosion") {
        const { radius } = eff;
        const victims = [];
        for (let dy = -radius; dy <= radius; dy++) {
          for (let dx = -radius; dx <= radius; dx++) {
            if (dx === 0 && dy === 0) continue;
            const ex = fx + dx;
            const ey = fy + dy;
            if (!inBounds(next.variant.board, ex, ey)) continue;
            const occ = next.board[ey][ex];
            if (!occ || occ === move.pieceId) continue;
            const oInst = next.pieces[occ];
            if (!oInst) continue;
            if (oInst.team === inst.team) continue;
            if (wound(occ)) continue;
            const oPiece = next.pieceTypes[oInst.typeId];
            if (!options.search) {
              next.captured.push({ team: oInst.team, typeId: oInst.typeId, by: inst.team });
            }
            if (oPiece) {
              next.scores[inst.team] = (next.scores[inst.team] ?? 0) + oPiece.value;
              if (oPiece.flags.royal) royalTeams.add(oInst.team);
            }
            pocketBlastVictim(occ);
            delete next.pieces[occ];
            next.board[ey][ex] = null;
            victims.push({ x: ex, y: ey });
          }
        }
        blasts.push({ x: fx, y: fy, radius, victims });
      } else if (eff.kind === "spawn") {
        const spawnPiece = next.pieceTypes[eff.pieceTypeId];
        if (spawnPiece) {
          const sx = move.from.x + eff.offset.x;
          const sy = move.from.y + eff.offset.y;
          if (inBounds(next.variant.board, sx, sy) && next.board[sy][sx] === null) {
            const sid = `spawn|${totalPly(state)}|${eff.pieceTypeId}|${eff.offset.x},${eff.offset.y}`;
            next.pieces[sid] = {
              id: sid,
              typeId: eff.pieceTypeId,
              lives: spawnPiece.lives ?? 1,
              team: inst.team,
              hasMoved: false
            };
            next.board[sy][sx] = sid;
          }
        }
      }
    }
    let promotionTypeId;
    if (piece.promotion && next.pieces[move.pieceId]) {
      const team = teamById(next.variant, inst.team);
      const farRank = team?.forward === "down" ? next.variant.board.height - 1 : 0;
      if (fy === farRank) {
        const options2 = piece.promotion.typeIds.filter((id) => !!next.pieceTypes[id]);
        const chosen = move.promotionTypeId && options2.includes(move.promotionTypeId) ? move.promotionTypeId : options2[0];
        const target = chosen ? next.pieceTypes[chosen] : void 0;
        if (target) {
          touch(move.pieceId);
          next.pieces[move.pieceId].lives = target.lives ?? 1;
          (_a = next.pieces[move.pieceId]).promotedFrom ?? (_a.promotedFrom = piece.id);
          if (piece.flags.random && !target.flags.random) {
            const typeId = `r|${move.pieceId}`;
            next.pieceTypes[typeId] = {
              ...target,
              id: typeId,
              flags: { ...target.flags, random: true }
            };
            next.pieces[move.pieceId].typeId = typeId;
            promotionTypeId = typeId;
          } else {
            promotionTypeId = target.id;
            next.pieces[move.pieceId].typeId = target.id;
          }
        }
      }
    }
    expireStagger(state, next, inst.team, wounded);
    const jealousKings = [];
    if (next.variant.rules?.includes("loyalty")) {
      const jealous = /* @__PURE__ */ new Set();
      for (let y = 0; y < next.board.length; y++) {
        const row = next.board[y];
        for (let x = 0; x < row.length; x++) {
          const id = row[x];
          if (!id) continue;
          const queenInst = next.pieces[id];
          if (!queenInst) continue;
          if (next.pieceTypes[queenInst.typeId]?.icon !== "queen") continue;
          for (const eye of movesFor(next, x, y)) {
            if (!eye.capturedId) continue;
            const prey = next.pieces[eye.capturedId];
            if (!prey) continue;
            if (!next.pieceTypes[prey.typeId]?.flags.royal) continue;
            jealous.add(queenInst.team);
            break;
          }
        }
      }
      for (const team of jealous) {
        for (const id of Object.keys(next.pieces)) {
          const doomed = next.pieces[id];
          if (doomed.team !== team) continue;
          if (!next.pieceTypes[doomed.typeId]?.flags.royal) continue;
          const at = findPiece(next, id);
          if (!at) continue;
          delete next.pieces[id];
          next.board[at.y][at.x] = null;
          royalTeams.add(team);
          jealousKings.push(team);
          blasts.push({ x: at.x, y: at.y, radius: 1, victims: [{ x: at.x, y: at.y }] });
        }
      }
    }
    let kingTookPredator = false;
    let predatorAtePrey;
    if (next.variant.rules?.includes("predator") && move.capturedId && capturedInst && capturedPiece && !hit && !hasSwap) {
      if (capturedPiece.flags.predator) {
        if (piece.flags.royal) {
          kingTookPredator = true;
        } else {
          const spot = respawnSquare(next, move.capturedId);
          if (spot) {
            next.pieces[move.capturedId] = capturedInst;
            next.board[spot.y][spot.x] = move.capturedId;
            next.scores[inst.team] = (next.scores[inst.team] ?? 0) - capturedPiece.value;
            if (next.hands) {
              const pocket = next.hands[inst.team];
              const held = capturedInst.promotedFrom ?? capturedInst.typeId;
              if (pocket && held) pocket[held] = Math.max(0, (pocket[held] ?? 0) - 1);
            }
          }
        }
      }
      if (piece.flags.predator && isPredatorPrey(capturedPiece)) {
        predatorAtePrey = capturedInst.team;
      }
    }
    const record = {
      move: { ...move, promotionTypeId },
      team: state.turn,
      notation: options.search ? "" : notationFor(
        state,
        move,
        piece,
        capturedPiece,
        promotionTypeId ? next.pieceTypes[promotionTypeId]?.name : void 0
      ),
      san: void 0,
      capturedName: options.search ? void 0 : capturedPiece?.name,
      blasts: blasts.length ? blasts : void 0,
      origin: options.origin
    };
    if (next.variant.rules?.includes("turning") && options.inspectBeforeTurn) {
      const order = next.variant.teams.map((team) => team.id);
      const idx = order.indexOf(next.turn);
      options.inspectBeforeTurn({
        ...next,
        turn: order[(idx + 1) % order.length],
        moveHistory: [...next.moveHistory, record]
      });
    }
    turnPieces(next);
    if (options.san) record.san = sanFor(state, move, next);
    return finishMove(next, record, options, {
      pieceTeam: inst.team,
      capturedRoyal: !hit && !hasSwap && !!capturedPiece?.flags.royal,
      royalTeams: [...royalTeams],
      kingTookPredator,
      predatorAtePrey,
      jealousKings
    });
  }
  var checkingStaggerExpiry = /* @__PURE__ */ new WeakSet();
  function expireStagger(state, next, mover, wounded) {
    const recovered = /* @__PURE__ */ new Map();
    for (const id of Object.keys(state.pieces)) {
      const previous = state.pieces[id];
      if (!previous.staggered || !previous.staggerRecovered || previous.displaced || previous.team === mover || wounded?.has(id)) continue;
      if (!next.pieces[id]) continue;
      recovered.set(id, next.pieces[id]);
      next.pieces[id] = { ...next.pieces[id] };
      delete next.pieces[id].staggered;
      delete next.pieces[id].staggerRecovered;
    }
    if (!recovered.size || checkingStaggerExpiry.has(state) || !isInCheck(next, mover)) return;
    checkingStaggerExpiry.add(state);
    try {
      if (!collectTeamMoves(state, mover, false, false, false).moves.length) {
        for (const [id, piece] of recovered) next.pieces[id] = piece;
      }
    } finally {
      checkingStaggerExpiry.delete(state);
    }
  }
  function finishMove(next, record, options, meta = {}) {
    const order = next.variant.teams.map((t) => t.id);
    const idx = order.indexOf(next.turn);
    next.turn = order[(idx + 1) % order.length];
    next.moveHistory = [...next.moveHistory, record];
    const checkedTeam = controlledTeamId(next.variant, next.turn);
    if (next.variant.winConditions.some((w) => w.kind === "threeCheck") && isInCheck(next, checkedTeam)) {
      const counts = { ...next.checks ?? {} };
      const checkingTeam = meta.pieceTeam ?? record.team;
      counts[checkingTeam] = (counts[checkingTeam] ?? 0) + 1;
      next.checks = counts;
    }
    if (options.san) {
      const key = positionKey(next);
      const repeats = countPosition(next, key) + 1;
      record.positionKey = key;
      record.repeats = repeats;
    }
    if (options.compute ?? true) detectOutcome(next, record.team, meta);
    return next;
  }
  function castleSide(move) {
    if (!move.castle) return true;
    if (move.castle.dir !== void 0) return move.castle.dir === 1;
    return move.finalTo.x > move.from.x;
  }
  function notationFor(state, move, piece, capturedPiece, promotionName) {
    if (move.castle) return castleSide(move) ? "O-O" : "O-O-O";
    const from = squareName(state.variant, move.from.x, move.from.y);
    const to = squareName(state.variant, move.finalTo.x, move.finalTo.y);
    if (move.drop) return `${piece.name} @${to}`;
    const cap = move.capturedId ? "x" : "-";
    const suffix = capturedPiece ? ` (${capturedPiece.name})` : "";
    const enPassant = move.capturedAt ? " e.p." : "";
    const promotion = promotionName ? `=${promotionName}` : "";
    const roll = move.roll ? ` (${move.roll})` : "";
    return `${piece.name} ${from}${cap}${to}${promotion}${roll}${enPassant}${suffix}`;
  }
  function sanFor(state, move, next) {
    if (move.pass) return "pass";
    const inst = state.pieces[move.pieceId];
    if (move.castle) {
      return (castleSide(move) ? "O-O" : "O-O-O") + checkSuffix(next, state.turn, inst?.team ?? state.turn);
    }
    if (move.drop) {
      const dropped = state.pieceTypes[move.drop.typeId];
      const letter2 = dropped && dropped.icon !== "pawn" ? SAN_LETTERS[dropped.icon] ?? "" : "";
      const target2 = squareName(state.variant, move.finalTo.x, move.finalTo.y);
      return `${letter2}@${target2}${checkSuffix(next, state.turn, inst?.team ?? state.turn)}`;
    }
    const piece = inst ? state.pieceTypes[inst.typeId] : void 0;
    const letter = piece && piece.icon !== "pawn" ? SAN_LETTERS[piece.icon] ?? "" : "";
    const target = squareName(state.variant, move.finalTo.x, move.finalTo.y);
    if (move.capturedId && !letter) {
      const from = squareName(state.variant, move.from.x, move.from.y);
      return `${from[0]}x${target}${promotionSuffix(state, move)}${checkSuffix(next, state.turn, inst?.team ?? state.turn)}`;
    }
    let hint = "";
    if (letter) {
      const rivals = sameTypeRivals(state, move, piece?.icon);
      if (rivals.length) {
        const sameFile = rivals.some((r) => r.x === move.from.x);
        const sameRank = rivals.some((r) => r.y === move.from.y);
        if (!sameFile) hint = String.fromCharCode(97 + move.from.x);
        else if (!sameRank) hint = String(state.variant.board.height - move.from.y);
        else hint = squareName(state.variant, move.from.x, move.from.y);
      }
    }
    const capture = move.capturedId ? "x" : "";
    return `${letter}${hint}${capture}${target}${promotionSuffix(state, move)}${checkSuffix(next, state.turn, inst?.team ?? state.turn)}`;
  }
  function sameTypeRivals(state, move, icon) {
    const rivals = [];
    if (!icon) return rivals;
    const inst = state.pieces[move.pieceId];
    if (!inst) return rivals;
    for (let y = 0; y < state.board.length; y++) {
      for (let x = 0; x < state.board[y].length; x++) {
        if (x === move.from.x && y === move.from.y) continue;
        const id = state.board[y][x];
        if (!id) continue;
        const other = state.pieces[id];
        if (other.team !== inst.team) continue;
        if (state.pieceTypes[other.typeId]?.icon !== icon) continue;
        const reaches = movesFor(state, x, y).some(
          (m) => m.finalTo.x === move.finalTo.x && m.finalTo.y === move.finalTo.y
        );
        if (reaches) rivals.push({ x, y });
      }
    }
    return rivals;
  }
  function promotionSuffix(state, move) {
    if (!move.promotionTypeId) return "";
    const piece = state.pieceTypes[move.promotionTypeId];
    const letter = piece ? SAN_LETTERS[piece.icon] : void 0;
    return letter ? `=${letter}` : "";
  }
  function checkSuffix(next, mover, pieceTeam = mover) {
    const checked = next.variant.teams.find(
      (team) => team.id !== pieceTeam && isInCheck(next, team.id)
    );
    if (!checked) return "";
    return hasAnyLegalMove(next, checked.id) ? "+" : "#";
  }
  function centreSquares(board) {
    const xs = [.../* @__PURE__ */ new Set([Math.floor((board.width - 1) / 2), Math.ceil((board.width - 1) / 2)])];
    const ys = [.../* @__PURE__ */ new Set([Math.floor((board.height - 1) / 2), Math.ceil((board.height - 1) / 2)])];
    return ys.flatMap((y) => xs.map((x) => ({ x, y })));
  }
  function royalOnCentre(state, teamId) {
    for (const square of centreSquares(state.variant.board)) {
      const id = state.board[square.y]?.[square.x];
      if (!id) continue;
      const inst = state.pieces[id];
      if (inst?.team === teamId && state.pieceTypes[inst.typeId]?.flags.royal) return true;
    }
    return false;
  }
  function royalOnFarRank(state, teamId) {
    const team = teamById(state.variant, teamId);
    const y = team?.forward === "down" ? state.variant.board.height - 1 : 0;
    const row = state.board[y];
    if (!row) return false;
    for (const id of row) {
      if (!id) continue;
      const inst = state.pieces[id];
      if (inst?.team === teamId && state.pieceTypes[inst.typeId]?.flags.royal) return true;
    }
    return false;
  }
  function detectOutcome(state, mover, meta = {}) {
    const { variant } = state;
    const army = meta.pieceTeam ?? mover;
    if (meta.jealousKings?.length) {
      if (meta.jealousKings.length > 1) {
        state.winner = "draw";
      } else if (meta.jealousKings[0] === mover) {
        state.winner = variant.teams.find((t) => t.id !== mover)?.id ?? "draw";
      } else {
        state.winner = mover;
      }
      state.status = "jealousy";
      return;
    }
    if (variant.winConditions.some((w) => w.kind === "predator")) {
      if (meta.kingTookPredator) {
        state.winner = mover;
        state.status = "predator-kill";
        return;
      }
      if (meta.predatorAtePrey) {
        const starved = !Object.values(state.pieces).some(
          (p) => p.team === meta.predatorAtePrey && isPredatorPrey(state.pieceTypes[p.typeId])
        );
        if (starved) {
          state.winner = mover;
          state.status = "predator-depletion";
          return;
        }
      }
    }
    if (variant.winConditions.some((w) => w.kind === "kingCapture")) {
      const dead = new Set(meta.royalTeams ?? []);
      if (dead.size > 1) {
        state.winner = "draw";
        state.status = "royal-captured";
        return;
      }
      if (dead.size === 1) {
        const gone = [...dead][0];
        if (gone === army) {
          state.winner = variant.teams.find((t) => t.id !== army)?.id ?? "draw";
          state.status = "royal-captured";
          return;
        }
        state.winner = army;
        state.status = "royal-captured";
        return;
      }
      if (meta.capturedRoyal) {
        state.winner = army;
        state.status = "royal-captured";
        return;
      }
    }
    if (variant.winConditions.some((w) => w.kind === "center") && royalOnCentre(state, army)) {
      state.winner = army;
      state.status = "center";
      return;
    }
    if (variant.winConditions.some((w) => w.kind === "threeCheck") && (state.checks?.[army] ?? 0) >= 3) {
      state.winner = army;
      state.status = "three-check";
      return;
    }
    for (const wc of variant.winConditions) {
      if (wc.kind === "points") {
        const teams = [army, ...variant.teams.map((t) => t.id).filter((id) => id !== army)];
        const winner = teams.find((id) => (wc.threshold ?? Infinity) <= (state.scores[id] ?? 0));
        if (winner) {
          state.winner = winner;
          state.status = "points";
          return;
        }
      }
    }
    for (const wc of variant.winConditions) {
      if (wc.kind !== "elimination") continue;
      if (!teamHasPieces(state, army)) {
        state.winner = variant.teams.find((t) => t.id !== army && teamHasPieces(state, t.id))?.id ?? "draw";
        state.status = "eliminated";
        return;
      }
      for (const team of variant.teams) {
        if (team.id === army) continue;
        const alive = teamHasPieces(state, team.id);
        if (!alive) {
          state.winner = army;
          state.status = "eliminated";
          return;
        }
      }
    }
    if (variant.winConditions.some((w) => w.kind === "race")) {
      const [first, second] = variant.teams;
      if (first && second) {
        const firstOn = royalOnFarRank(state, first.id);
        const secondOn = royalOnFarRank(state, second.id);
        if (mover === second.id) {
          if (firstOn) {
            state.winner = secondOn ? "draw" : first.id;
            state.status = "race";
            return;
          }
          if (secondOn) {
            state.winner = second.id;
            state.status = "race";
            return;
          }
        } else if (secondOn) {
          state.winner = second.id;
          state.status = "race";
          return;
        }
      }
    }
    const opponent = state.turn;
    const defender = controlledTeamId(variant, opponent);
    if (!hasAnyLegalMove(state, defender)) {
      if (variant.winConditions.some((w) => w.kind === "antichess")) {
        state.winner = opponent;
        state.status = "antichess";
        return;
      }
      const checked = isInCheck(state, defender);
      if (checked) {
        if (variant.winConditions.some((w) => w.kind === "checkmate")) {
          state.winner = army;
          state.status = "checkmate";
          return;
        }
      } else {
        if (variant.winConditions.some((w) => w.kind === "race")) {
          const there = variant.teams.find(
            (t) => t.id !== opponent && royalOnFarRank(state, t.id)
          );
          if (there) {
            state.winner = there.id;
            state.status = "race";
            return;
          }
        }
        state.winner = "draw";
        state.status = "stalemate";
        return;
      }
    }
    const last = state.moveHistory[state.moveHistory.length - 1];
    if (last?.repeats && last.repeats >= 3) {
      state.winner = "draw";
      state.status = "threefold";
      return;
    }
  }

  // src/engine/templates.ts
  var ORTH = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 }
  ];
  var DIAG = [
    { x: 1, y: 1 },
    { x: 1, y: -1 },
    { x: -1, y: 1 },
    { x: -1, y: -1 }
  ];
  var ALL8 = [...ORTH, ...DIAG];
  var KNIGHT = [
    { x: 1, y: 2 },
    { x: 2, y: 1 },
    { x: 2, y: -1 },
    { x: 1, y: -2 },
    { x: -1, y: -2 },
    { x: -2, y: -1 },
    { x: -2, y: 1 },
    { x: -1, y: 2 }
  ];
  function emptyBoard(width, height) {
    const tiles = Array.from(
      { length: height },
      () => Array.from({ length: width }, () => ({ terrain: "normal" }))
    );
    return { width, height, tiles };
  }
  function leaper(vectors, id = uid(), firstMoveOnly = false) {
    return { id, kind: "leaper", vectors, maxRange: 0, firstMoveOnly };
  }
  function slider(vectors, maxRange = 0, id = uid()) {
    return { id, kind: "slider", vectors, maxRange };
  }
  function makePiece(partial) {
    return {
      id: partial.id ?? uid(),
      name: partial.name,
      icon: partial.icon ?? "custom",
      symbol: partial.symbol ?? partial.name.slice(0, 1),
      value: partial.value ?? 1,
      move: partial.move ?? [leaper(ALL8)],
      capture: partial.capture ?? [],
      flags: defaultPieceFlags(partial.flags),
      effects: partial.effects ?? [],
      promotion: partial.promotion ?? null
    };
  }
  function put(setup, typeId, team, x, y) {
    setup.push({ typeId, team, x, y });
  }
  function classicChess() {
    const king = makePiece({ name: "King", icon: "king", value: 0, move: [leaper(ALL8)], flags: { royal: true } });
    const queen = makePiece({ name: "Queen", icon: "queen", value: 9, move: [slider(ALL8)] });
    const rook = makePiece({ name: "Rook", icon: "rook", value: 5, move: [slider(ORTH)] });
    const bishop = makePiece({ name: "Bishop", icon: "bishop", value: 3, move: [slider(DIAG)] });
    const knight = makePiece({ name: "Knight", icon: "knight", value: 3, move: [leaper(KNIGHT)], flags: { jump: true } });
    const pawn = makePiece({
      name: "Pawn",
      icon: "pawn",
      value: 1,
      move: [leaper([{ x: 0, y: -1 }])],
      capture: [leaper([{ x: -1, y: -1 }, { x: 1, y: -1 }])],
      flags: { enPassant: true }
    });
    const doubleStep = slider([{ x: 0, y: -1 }], 2);
    doubleStep.firstMoveOnly = true;
    pawn.move = [...pawn.move, doubleStep];
    pawn.promotion = { typeIds: [queen.id, rook.id, bishop.id, knight.id] };
    const pieceTypes = [king, queen, rook, bishop, knight, pawn];
    const setup = [];
    const back = ["rook", "knight", "bishop", "queen", "king", "bishop", "knight", "rook"];
    const byName = (name) => pieceTypes.find((p) => p.name === name).id;
    for (const team of ["black", "white"]) {
      const rank = team === "black" ? 0 : 7;
      const pawnRank = team === "black" ? 1 : 6;
      back.forEach((n, x) => put(setup, byName(n[0].toUpperCase() + n.slice(1)), team, x, rank));
      for (let x = 0; x < 8; x++) put(setup, pawn.id, team, x, pawnRank);
    }
    return {
      schema: 1,
      id: "classic",
      name: "Classic Chess",
      description: "The standard 8\xD78 game, rebuilt with the same rule system the Maker uses.",
      board: emptyBoard(8, 8),
      teams: [
        { id: "white", name: "White", color: "#f4f1ea", forward: "up" },
        { id: "black", name: "Black", color: "#3f3f46", forward: "down" }
      ],
      pieceTypes,
      setup,
      winConditions: [
        { id: uid(), kind: "checkmate" },
        { id: uid(), kind: "kingCapture" }
      ]
    };
  }
  function miniChess() {
    const king = makePiece({ name: "King", icon: "king", value: 0, move: [leaper(ALL8)], flags: { royal: true } });
    const queen = makePiece({ name: "Queen", icon: "queen", value: 9, move: [slider(ALL8)] });
    const rook = makePiece({ name: "Rook", icon: "rook", value: 5, move: [slider(ORTH)] });
    const knight = makePiece({ name: "Knight", icon: "knight", value: 3, move: [leaper(KNIGHT)], flags: { jump: true } });
    const pawn = makePiece({
      name: "Pawn",
      icon: "pawn",
      value: 1,
      move: [leaper([{ x: 0, y: -1 }])],
      capture: [leaper([{ x: -1, y: -1 }, { x: 1, y: -1 }])],
      flags: { enPassant: true }
    });
    const miniDouble = slider([{ x: 0, y: -1 }], 2);
    miniDouble.firstMoveOnly = true;
    pawn.move = [...pawn.move, miniDouble];
    pawn.promotion = { typeIds: [queen.id, rook.id, knight.id] };
    const pieceTypes = [king, queen, rook, knight, pawn];
    const setup = [];
    const byName = (name) => pieceTypes.find((p) => p.name === name).id;
    for (const team of ["black", "white"]) {
      const rank = team === "black" ? 0 : 5;
      const pawnRank = team === "black" ? 1 : 4;
      const row = ["Rook", "Knight", "Queen", "King", "Knight", "Rook"];
      row.forEach((n, x) => put(setup, byName(n), team, x, rank));
      for (let x = 0; x < 6; x++) put(setup, pawn.id, team, x, pawnRank);
    }
    return {
      schema: 1,
      id: "mini",
      name: "Mini Chess",
      description: "A fast 6\xD76 duel. Pawns get a double step and promote to a piece of your choice.",
      board: emptyBoard(6, 6),
      teams: [
        { id: "white", name: "White", color: "#f4f1ea", forward: "up" },
        { id: "black", name: "Black", color: "#3f3f46", forward: "down" }
      ],
      pieceTypes,
      setup,
      winConditions: [
        { id: uid(), kind: "checkmate" },
        { id: uid(), kind: "kingCapture" }
      ]
    };
  }
  function onlyHorses() {
    const horse = makePiece({
      name: "Horse",
      icon: "knight",
      value: 1,
      move: [leaper(KNIGHT)],
      flags: { jump: true }
    });
    const royalHorse = makePiece({
      name: "Royal Horse",
      icon: "king",
      value: 0,
      move: [leaper(KNIGHT)],
      flags: { jump: true, royal: true }
    });
    const pieceTypes = [royalHorse, horse];
    const setup = [];
    const back = [horse, horse, horse, horse, royalHorse, horse, horse, horse];
    for (const team of ["black", "white"]) {
      const rank = team === "black" ? 0 : 7;
      const pawnRank = team === "black" ? 1 : 6;
      back.forEach((piece, x) => put(setup, piece.id, team, x, rank));
      for (let x = 0; x < 8; x++) put(setup, horse.id, team, x, pawnRank);
    }
    return {
      schema: 1,
      id: "horses",
      name: "Only Horses",
      description: "Every piece is a horse and every horse jumps. The royal horse is the one to watch.",
      board: emptyBoard(8, 8),
      teams: [
        { id: "white", name: "White", color: "#f4f1ea", forward: "up" },
        { id: "black", name: "Black", color: "#3f3f46", forward: "down" }
      ],
      pieceTypes,
      setup,
      winConditions: [
        { id: uid(), kind: "checkmate" },
        { id: uid(), kind: "kingCapture" },
        { id: uid(), kind: "elimination" }
      ]
    };
  }
  function bombQueen() {
    const king = makePiece({ name: "King", icon: "king", value: 0, move: [leaper(ALL8)], flags: { royal: true } });
    const rook = makePiece({ name: "Rook", icon: "rook", value: 5, move: [slider(ORTH)] });
    const bishop = makePiece({ name: "Bishop", icon: "bishop", value: 3, move: [slider(DIAG)] });
    const knight = makePiece({ name: "Knight", icon: "knight", value: 3, move: [leaper(KNIGHT)], flags: { jump: true } });
    const pawn = makePiece({
      name: "Pawn",
      icon: "pawn",
      value: 1,
      move: [leaper([{ x: 0, y: -1 }])],
      capture: [leaper([{ x: -1, y: -1 }, { x: 1, y: -1 }])],
      flags: { enPassant: true }
    });
    const queen = makePiece({
      name: "Bomb Queen",
      icon: "queen",
      value: 9,
      move: [leaper(ALL8)],
      effects: [{ kind: "explosion", radius: 1 }],
      promotion: { typeIds: [pawn.id] }
    });
    pawn.promotion = { typeIds: [queen.id, rook.id, bishop.id, knight.id] };
    const doubleStep = slider([{ x: 0, y: -1 }], 2);
    doubleStep.firstMoveOnly = true;
    pawn.move = [...pawn.move, doubleStep];
    const pieceTypes = [king, queen, rook, bishop, knight, pawn];
    const setup = [];
    const back = [rook, knight, bishop, queen, king, bishop, knight, rook];
    for (const team of ["black", "white"]) {
      const rank = team === "black" ? 0 : 7;
      const pawnRank = team === "black" ? 1 : 6;
      back.forEach((piece, x) => put(setup, piece.id, team, x, rank));
      for (let x = 0; x < 8; x++) put(setup, pawn.id, team, x, pawnRank);
    }
    return {
      schema: 1,
      id: "bomb-queen",
      name: "Bomb Queen",
      description: "Classic chess with a bomb for a queen: it steps one square in any direction and detonates on every capture.",
      board: emptyBoard(8, 8),
      teams: [
        { id: "white", name: "White", color: "#f4f1ea", forward: "up" },
        { id: "black", name: "Black", color: "#3f3f46", forward: "down" }
      ],
      pieceTypes,
      setup,
      winConditions: [
        { id: uid(), kind: "checkmate" },
        { id: uid(), kind: "kingCapture" }
      ]
    };
  }
  function chaosLab() {
    const king = makePiece({ name: "Warden", icon: "king", value: 0, move: [leaper(ALL8)], flags: { royal: true } });
    const crawler = makePiece({
      name: "Crawler",
      icon: "rook",
      value: 4,
      move: [slider(ORTH, 2)],
      flags: { jump: true }
    });
    const diver = makePiece({
      name: "Diver",
      icon: "bishop",
      value: 3,
      move: [slider(DIAG)]
    });
    const leaper31 = makePiece({
      name: "Long Leaper",
      icon: "knight",
      value: 4,
      move: [
        leaper([
          { x: 3, y: 1 },
          { x: 3, y: -1 },
          { x: -3, y: 1 },
          { x: -3, y: -1 },
          { x: 1, y: 3 },
          { x: 1, y: -3 },
          { x: -1, y: 3 },
          { x: -1, y: -3 }
        ])
      ],
      flags: { jump: true }
    });
    const diagonal2 = makePiece({
      name: "Spider",
      icon: "custom",
      symbol: "\u2726",
      value: 2,
      move: [leaper([{ x: 2, y: 2 }, { x: 2, y: -2 }, { x: -2, y: 2 }, { x: -2, y: -2 }])],
      flags: { jump: true }
    });
    const bomber = makePiece({
      name: "Bomber",
      icon: "custom",
      symbol: "\u2604",
      value: 5,
      move: [leaper(ALL8)],
      flags: { mirror: true },
      effects: [{ kind: "explosion", radius: 1 }]
    });
    const gem = makePiece({
      name: "Gem",
      icon: "pawn",
      value: 3,
      move: [leaper([{ x: 0, y: -1 }])],
      capture: [leaper([{ x: -1, y: 0 }, { x: 1, y: 0 }])],
      flags: { uncapturable: true }
    });
    const pieceTypes = [king, crawler, diver, leaper31, diagonal2, bomber, gem];
    const board = emptyBoard(8, 8);
    board.tiles[3][3] = { terrain: "portal", target: { x: 5, y: 5 } };
    board.tiles[5][5] = { terrain: "portal", target: { x: 3, y: 3 } };
    board.tiles[2][6] = { terrain: "wall" };
    board.tiles[5][1] = { terrain: "wall" };
    const setup = [];
    for (const team of ["black", "white"]) {
      const rank = team === "black" ? 0 : 7;
      const pawnRank = team === "black" ? 1 : 6;
      if (team === "black") {
        put(setup, king.id, team, 3, rank);
        put(setup, crawler.id, team, 0, rank);
        put(setup, crawler.id, team, 7, rank);
        put(setup, diver.id, team, 2, rank);
        put(setup, diver.id, team, 5, rank);
        put(setup, leaper31.id, team, 1, rank);
        put(setup, leaper31.id, team, 6, rank);
        put(setup, diagonal2.id, team, 4, rank);
        put(setup, bomber.id, team, 0, 2);
      } else {
        put(setup, king.id, team, 4, rank);
        put(setup, crawler.id, team, 0, rank);
        put(setup, crawler.id, team, 7, rank);
        put(setup, diver.id, team, 2, rank);
        put(setup, diver.id, team, 5, rank);
        put(setup, leaper31.id, team, 1, rank);
        put(setup, leaper31.id, team, 6, rank);
        put(setup, diagonal2.id, team, 3, rank);
        put(setup, bomber.id, team, 7, 5);
      }
      for (let x = 0; x < 8; x += 2) put(setup, gem.id, team, x, pawnRank);
    }
    return {
      schema: 1,
      id: "chaos",
      name: "Chaos Lab",
      description: "Portals, walls, uncapturable gems and a bomber whose blasts destroy enemies but spare its own side.",
      board,
      teams: [
        { id: "white", name: "Ivory", color: "#f4f1ea", forward: "up" },
        { id: "black", name: "Onyx", color: "#a78bfa", forward: "down" }
      ],
      pieceTypes,
      setup,
      winConditions: [
        { id: uid(), kind: "kingCapture" },
        { id: uid(), kind: "elimination" }
      ]
    };
  }
  function predatorChess() {
    const king = makePiece({ name: "King", icon: "king", value: 0, move: [leaper(ALL8)], flags: { royal: true } });
    const predator = makePiece({
      name: "Predator",
      icon: "custom",
      symbol: "\u2620",
      value: 9,
      move: [slider(ALL8)],
      flags: { predator: true }
    });
    predator.images = ["/pieces/predator/PredWhite.png", "/pieces/predator/PredBlack.png"];
    const rook = makePiece({ name: "Rook", icon: "rook", value: 5, move: [slider(ORTH)] });
    const bishop = makePiece({ name: "Bishop", icon: "bishop", value: 3, move: [slider(DIAG)] });
    const knight = makePiece({ name: "Knight", icon: "knight", value: 3, move: [leaper(KNIGHT)], flags: { jump: true } });
    const pawn = makePiece({
      name: "Pawn",
      icon: "pawn",
      value: 1,
      move: [leaper([{ x: 0, y: -1 }])],
      capture: [leaper([{ x: -1, y: -1 }, { x: 1, y: -1 }])],
      flags: { enPassant: true }
    });
    const doubleStep = slider([{ x: 0, y: -1 }], 2);
    doubleStep.firstMoveOnly = true;
    pawn.move = [...pawn.move, doubleStep];
    pawn.promotion = { typeIds: [rook.id, bishop.id, knight.id] };
    const pieceTypes = [king, predator, rook, bishop, knight, pawn];
    const setup = [];
    const back = [rook, knight, bishop, predator, king, bishop, knight, rook];
    for (const team of ["black", "white"]) {
      const rank = team === "black" ? 0 : 7;
      const pawnRank = team === "black" ? 1 : 6;
      back.forEach((piece, x) => put(setup, piece.id, team, x, rank));
      for (let x = 0; x < 8; x++) put(setup, pawn.id, team, x, pawnRank);
    }
    return {
      schema: 1,
      id: "predator",
      name: "Predator Chess",
      description: "The queens are Predators: they must take the pawns and minors they see, come back when taken, and only a King can slay one for good.",
      board: emptyBoard(8, 8),
      teams: [
        { id: "white", name: "White", color: "#f4f1ea", forward: "up" },
        { id: "black", name: "Black", color: "#3f3f46", forward: "down" }
      ],
      pieceTypes,
      setup,
      rules: ["predator"],
      winConditions: [
        { id: uid(), kind: "predator" },
        { id: uid(), kind: "checkmate" },
        { id: uid(), kind: "kingCapture" }
      ]
    };
  }
  function loyaltyChess() {
    const base = classicChess();
    return {
      ...base,
      id: "loyalty",
      name: "Loyalty Chess",
      description: "The king is jealous: if his queen checks the enemy king, he explodes in a rage and loses the game \u2014 so stepping into her gaze can win it.",
      rules: ["loyalty"],
      winConditions: [
        { id: uid(), kind: "checkmate" },
        { id: uid(), kind: "kingCapture" }
      ]
    };
  }
  function hypergamyChess() {
    const base = classicChess();
    return {
      ...base,
      id: "hypergamy",
      name: "Hypergamy",
      description: "A piece may only capture pieces of equal or higher value: a pawn takes all, a queen only queens \u2014 but the king takes anyone.",
      rules: ["hypergamy"],
      winConditions: [
        { id: uid(), kind: "checkmate" },
        { id: uid(), kind: "kingCapture" }
      ]
    };
  }
  function spinningChess() {
    const base = classicChess();
    return {
      ...base,
      id: "spinning",
      name: "Spinning Chess",
      description: "Regular chess, except every piece never stops spinning.",
      rules: ["spinning"]
    };
  }
  function puppetChess() {
    const base = classicChess();
    return {
      ...base,
      id: "puppet",
      name: "Puppet Chess",
      description: "Move the opposing army instead of your own. Pieces still work for their own color, and that color still wins or loses.",
      rules: ["puppet"]
    };
  }
  function turnChess(seed = Math.floor(Math.random() * 2 ** 31)) {
    const base = classicChess();
    return {
      ...base,
      id: "turn",
      name: "Turn Chess",
      description: "After every move, each piece randomly turns 45\xB0 left, 45\xB0 right, or not at all, and its moves turn with it. A pawn\u2019s opening charge follows its facing and dashes straight past whatever stands in between.",
      rules: ["turning"],
      randomSeed: seed
    };
  }
  function reseedTurnChess(variant) {
    return { ...variant, randomSeed: Math.floor(Math.random() * 2 ** 31) };
  }
  function blankVariant(width = 8, height = 8) {
    const king = makePiece({ name: "King", icon: "king", value: 0, move: [leaper(ALL8)], flags: { royal: true } });
    const pawn = makePiece({
      name: "Pawn",
      icon: "pawn",
      value: 1,
      move: [leaper([{ x: 0, y: -1 }])],
      capture: [leaper([{ x: -1, y: -1 }, { x: 1, y: -1 }])],
      flags: { enPassant: true }
    });
    return {
      schema: 1,
      id: "blank",
      name: "Untitled Variant",
      description: "A blank canvas. Paint the board, then place your army.",
      board: emptyBoard(width, height),
      teams: [
        { id: "white", name: "White", color: "#f4f1ea", forward: "up" },
        { id: "black", name: "Black", color: "#3f3f46", forward: "down" }
      ],
      pieceTypes: [king, pawn],
      setup: [],
      winConditions: [
        { id: uid(), kind: "checkmate" },
        { id: uid(), kind: "kingCapture" }
      ]
    };
  }
  function randomChess(seed = Math.floor(Math.random() * 2 ** 31)) {
    const base = classicChess();
    const pieceTypes = base.pieceTypes.map(
      (piece) => piece.flags.royal ? piece : { ...piece, flags: { ...piece.flags, random: true } }
    );
    const byName = new Map(pieceTypes.map((p) => [p.name, p.id]));
    const setup = base.setup.map((s) => ({
      ...s,
      typeId: byName.get(pieceTypes.find((p) => p.id === s.typeId)?.name ?? "") ?? s.typeId
    }));
    return {
      ...base,
      id: "random",
      name: "Random Chess",
      description: "Every piece but the king is rolled anew after every move, so nobody knows what they will be.",
      pieceTypes,
      setup,
      randomSeed: seed
    };
  }
  function shuffle(list) {
    const out2 = list.slice();
    for (let i = out2.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out2[i], out2[j]] = [out2[j], out2[i]];
    }
    return out2;
  }
  function randomBackRank() {
    const rank = Array(8).fill(null);
    const free = () => [0, 1, 2, 3, 4, 5, 6, 7].filter((x) => rank[x] === null);
    const pick = (list) => list[Math.floor(Math.random() * list.length)];
    rank[pick([0, 2, 4, 6])] = "B";
    rank[pick([1, 3, 5, 7])] = "B";
    const afterBishops = free();
    rank[pick(afterBishops)] = "Q";
    const knights = shuffle(free()).slice(0, 2);
    for (const x of knights) rank[x] = "N";
    const last = free().sort((a, b) => a - b);
    rank[last[0]] = "R";
    rank[last[1]] = "K";
    rank[last[2]] = "R";
    return rank;
  }
  function reshuffleChess960(variant) {
    const names = {
      K: "King",
      Q: "Queen",
      R: "Rook",
      B: "Bishop",
      N: "Knight"
    };
    const ids = new Map(variant.pieceTypes.map((p) => [p.name.toLowerCase(), p.id]));
    const order = randomBackRank();
    const wanted = order.map((letter) => ids.get(names[letter].toLowerCase()));
    if (wanted.some((id) => !id)) return variant;
    const height = variant.board.height;
    const home = (team) => team === variant.teams[0]?.id ? height - 1 : 0;
    const setup = variant.setup.filter((s) => s.y !== home(s.team));
    for (const team of variant.teams) {
      const y = home(team.id);
      wanted.forEach((typeId, x) => {
        if (typeId) setup.push({ typeId, team: team.id, x, y });
      });
    }
    return { ...variant, setup };
  }
  function chess960() {
    const base = classicChess();
    const dealt = reshuffleChess960(base);
    return {
      ...base,
      id: "chess960",
      name: "Chess960",
      description: "The starting position of the home rank pieces is randomized.",
      setup: dealt.setup
    };
  }
  function kingOfTheHill() {
    const base = classicChess();
    return {
      ...base,
      id: "king-of-the-hill",
      name: "King of the Hill",
      description: "Bring your King to the center to win the game.",
      winConditions: [
        { id: uid(), kind: "checkmate" },
        { id: uid(), kind: "kingCapture" },
        { id: uid(), kind: "center" }
      ]
    };
  }
  function threeCheck() {
    const base = classicChess();
    return {
      ...base,
      id: "three-check",
      name: "Three-Check",
      description: "Check your opponent 3 times to win the game.",
      winConditions: [
        { id: uid(), kind: "checkmate" },
        { id: uid(), kind: "kingCapture" },
        { id: uid(), kind: "threeCheck" }
      ]
    };
  }
  function antichess() {
    const base = classicChess();
    const pieceTypes = base.pieceTypes.map((piece) => {
      if (piece.icon === "king") {
        return { ...piece, flags: { ...piece.flags, royal: false } };
      }
      if (piece.icon === "pawn") {
        const targets = base.pieceTypes.filter((p) => p.icon !== "pawn").map((p) => p.id);
        return { ...piece, promotion: { typeIds: targets } };
      }
      return piece;
    });
    return {
      ...base,
      id: "antichess",
      name: "Antichess",
      description: "Lose all your pieces (or get stalemated) to win the game.",
      pieceTypes,
      rules: ["forcedCapture"],
      winConditions: [{ id: uid(), kind: "antichess" }]
    };
  }
  function horde() {
    const base = classicChess();
    const pawn = base.pieceTypes.find((p) => p.icon === "pawn");
    const setup = base.setup.filter((s) => s.team !== "white");
    for (let y = 4; y <= 7; y++) {
      for (let x = 0; x < 8; x++) setup.push({ typeId: pawn.id, team: "white", x, y });
    }
    for (const x of [1, 2, 5, 6]) setup.push({ typeId: pawn.id, team: "white", x, y: 3 });
    return {
      ...base,
      id: "horde",
      name: "Horde",
      description: "One side has a large number of pawns, the other has a normal army.",
      setup,
      winConditions: [
        { id: uid(), kind: "checkmate" },
        { id: uid(), kind: "elimination" }
      ]
    };
  }
  function racingKings() {
    const base = classicChess();
    const ids = new Map(base.pieceTypes.map((p) => [p.name, p.id]));
    const byLetter = {
      k: "King",
      q: "Queen",
      r: "Rook",
      b: "Bishop",
      n: "Knight",
      K: "King",
      Q: "Queen",
      R: "Rook",
      B: "Bishop",
      N: "Knight"
    };
    const rows = [
      ["krbnNBRK", 6],
      ["qrbnNBRQ", 7]
    ];
    const setup = [];
    for (const [row, y] of rows) {
      row.split("").forEach((ch, x) => {
        const typeId = ids.get(byLetter[ch]);
        if (!typeId) return;
        const team = ch === ch.toLowerCase() ? "black" : "white";
        setup.push({ typeId, team, x, y });
      });
    }
    return {
      ...base,
      id: "racing-kings",
      name: "Racing Kings",
      description: "Get your king to the other side of the board to win.",
      // Both armies advance the same way: the eighth rank is the goal for each.
      teams: base.teams.map((t) => ({ ...t, forward: "up" })),
      setup,
      rules: ["noCheck", "noCastle"],
      winConditions: [{ id: uid(), kind: "race" }]
    };
  }
  function atomic() {
    const base = classicChess();
    return {
      ...base,
      id: "atomic",
      name: "Atomic",
      description: "Nuke your opponent's king to win.",
      rules: ["atomic"],
      winConditions: [
        { id: uid(), kind: "kingCapture" },
        { id: uid(), kind: "checkmate" }
      ]
    };
  }
  function crazyhouse() {
    const base = classicChess();
    return {
      ...base,
      id: "crazyhouse",
      name: "Crazyhouse",
      description: "Captured pieces can be dropped back on the board instead of moving a piece.",
      rules: ["crazyhouse"],
      winConditions: [
        { id: uid(), kind: "checkmate" },
        { id: uid(), kind: "kingCapture" }
      ]
    };
  }
  function bossFight() {
    const base = classicChess();
    const boss = makePiece({
      name: "Boss",
      icon: "custom",
      symbol: "B",
      value: 25,
      move: [leaper(ALL8), leaper(KNIGHT)],
      flags: { jump: false }
    });
    boss.lives = 5;
    boss.presentation = "boss";
    boss.images = ["/pieces/boss/boss.svg", "/pieces/boss/boss.svg"];
    return {
      ...base,
      id: "boss-fight",
      name: "Boss Fight",
      description: "A five-life Centaur: king steps plus knight jumps, no sliding. Hits stagger it through its recovery move and your next move. Kings parry safely from their own square.",
      pieceTypes: [...base.pieceTypes, boss],
      setup: [...base.setup.filter((p) => p.team === "white"), { typeId: boss.id, team: "black", x: 4, y: 0 }],
      winConditions: [...base.winConditions, { id: uid(), kind: "elimination" }]
    };
  }
  var TEMPLATES = [
    { id: "classic", name: "Classic Chess", description: "Standard 8\xD78", build: classicChess },
    { id: "boss-fight", name: "Boss Fight", description: "Five-life Centaur. Strike, stagger, parry.", build: bossFight },
    { id: "mini", name: "Mini Chess", description: "Fast 6\xD76", build: miniChess },
    { id: "horses", name: "Only Horses", description: "Every piece jumps", build: onlyHorses },
    { id: "random", name: "Random Chess", description: "The pieces change", build: randomChess },
    { id: "bomb-queen", name: "Bomb Queen", description: "A queen that detonates", build: bombQueen },
    { id: "chaos", name: "Chaos Lab", description: "Portals and bombers", build: chaosLab },
    {
      id: "chess960",
      name: "Chess960",
      description: "A shuffled back rank",
      build: chess960,
      freshSetup: reshuffleChess960
    },
    {
      id: "king-of-the-hill",
      name: "King of the Hill",
      description: "The king takes the centre",
      build: kingOfTheHill
    },
    {
      id: "three-check",
      name: "Three-Check",
      description: "Three checks win",
      build: threeCheck
    },
    {
      id: "antichess",
      name: "Antichess",
      description: "Lose everything to win",
      build: antichess
    },
    {
      id: "horde",
      name: "Horde",
      description: "36 pawns against an army",
      build: horde
    },
    {
      id: "racing-kings",
      name: "Racing Kings",
      description: "First king to the far rank",
      build: racingKings
    },
    {
      id: "atomic",
      name: "Atomic",
      description: "Captures explode",
      build: atomic
    },
    {
      id: "crazyhouse",
      name: "Crazyhouse",
      description: "Captured pieces come back",
      build: crazyhouse
    },
    {
      id: "predator",
      name: "Predator Chess",
      description: "A queen that cannot resist the hunt",
      build: predatorChess
    },
    {
      id: "loyalty",
      name: "Loyalty Chess",
      description: "A queen that checks dooms her own king",
      build: loyaltyChess
    },
    {
      id: "hypergamy",
      name: "Hypergamy",
      description: "Take only your equals or betters",
      build: hypergamyChess
    },
    {
      id: "spinning",
      name: "Spinning Chess",
      description: "Regular chess, every piece spinning",
      build: spinningChess
    },
    {
      id: "puppet",
      name: "Puppet Chess",
      description: "Move the opposing army",
      build: puppetChess
    },
    {
      id: "turn",
      name: "Turn Chess",
      description: "Every piece randomly turns 45\xB0 or stays put after each move",
      build: turnChess,
      freshSetup: reseedTurnChess
    }
  ];

  // src/engine/ai/evaluate.ts
  var MATERIAL_SCALE = 100;
  function squareKey(x, y) {
    return `${x},${y}`;
  }
  var forwardCache = /* @__PURE__ */ new WeakMap();
  function forwardOf2(variant) {
    const cached = forwardCache.get(variant);
    if (cached) return cached;
    const forward = {};
    for (const team of variant.teams) forward[team.id] = team.forward;
    forwardCache.set(variant, forward);
    return forward;
  }
  var centreCache = /* @__PURE__ */ new WeakMap();
  function centresOf(variant) {
    const cached = centreCache.get(variant);
    if (cached) return cached;
    const squares = centreSquares(variant.board);
    centreCache.set(variant, squares);
    return squares;
  }
  var royalX = [];
  var royalY = [];
  var royalTeam = [];
  function scanSide(state, teamId) {
    let mobility = 0;
    const attacks = /* @__PURE__ */ new Map();
    for (const id in state.pieces) {
      const inst = state.pieces[id];
      if (inst.team !== teamId) continue;
      const at = findPiece(state, id);
      if (!at) continue;
      for (const move of movesFor(state, at.x, at.y)) {
        mobility += 1;
        if (!move.capturedId) continue;
        const key = squareKey(move.finalTo.x, move.finalTo.y);
        attacks.set(key, (attacks.get(key) ?? 0) + 1);
      }
    }
    return { mobility, attacks };
  }
  function mergeInto(target, extra) {
    target.mobility += extra.mobility;
    for (const [key, count] of extra.attacks) {
      target.attacks.set(key, (target.attacks.get(key) ?? 0) + count);
    }
  }
  function defenderCount(state, teamId, victimId, at, victimBecomes) {
    const scratch = cloneState(state);
    const victim = scratch.pieces[victimId];
    if (!victim) return 0;
    scratch.pieces[victimId] = { ...victim, team: victimBecomes };
    let count = 0;
    for (const id in scratch.pieces) {
      const inst = scratch.pieces[id];
      if (inst.team !== teamId || id === victimId) continue;
      const pos = findPiece(scratch, id);
      if (!pos) continue;
      for (const move of movesFor(scratch, pos.x, pos.y)) {
        if (move.capturedId !== victimId) continue;
        if (move.finalTo.x !== at.x || move.finalTo.y !== at.y) continue;
        count += 1;
        break;
      }
    }
    return count;
  }
  function threatScore(state, teamId, myScan, enemyScan) {
    const opponents = state.variant.teams.filter((t) => t.id !== teamId);
    if (!opponents.length) return 0;
    let score = 0;
    for (let y = 0; y < state.board.length; y++) {
      const row = state.board[y];
      for (let x = 0; x < row.length; x++) {
        const id = row[x];
        if (!id) continue;
        const inst = state.pieces[id];
        const piece = state.pieceTypes[inst.typeId];
        if (!piece) continue;
        const mine = inst.team === teamId;
        const key = squareKey(x, y);
        const attackers = mine ? enemyScan.attacks.get(key) ?? 0 : myScan.attacks.get(key) ?? 0;
        if (attackers === 0) continue;
        const defenders = mine ? defenderCount(state, teamId, id, { x, y }, opponents[0].id) : defenderCount(state, inst.team, id, { x, y }, teamId);
        const sign = mine ? -1 : 1;
        score += sign * piece.value * (defenders === 0 ? 45 : 12);
      }
    }
    return score;
  }
  function nearestEnemy(state, x, y, team) {
    let nearest = 99;
    for (let ry = 0; ry < state.board.length; ry++) {
      const row = state.board[ry];
      for (let rx = 0; rx < row.length; rx++) {
        const id = row[rx];
        if (!id) continue;
        const inst = state.pieces[id];
        if (inst.team === team) continue;
        const distance = Math.max(Math.abs(rx - x), Math.abs(ry - y));
        if (distance < nearest) nearest = distance;
      }
    }
    return nearest;
  }
  function evaluate(state, teamId, options = {}) {
    const { variant } = state;
    const boardW = variant.board.width;
    const boardH = variant.board.height;
    const centerX = (boardW - 1) / 2;
    const centerY = (boardH - 1) / 2;
    const maxDist = Math.max(1, Math.hypot(centerX, centerY));
    const span = Math.max(1, boardH - 1);
    const forward = forwardOf2(variant);
    const hillWins = variant.winConditions.some((w) => w.kind === "center");
    const hill = hillWins ? centresOf(variant) : [];
    const hillScale = Math.max(1, (boardW + boardH) / 4);
    const threeCheck2 = variant.winConditions.some((w) => w.kind === "threeCheck");
    const raceWins = variant.winConditions.some((w) => w.kind === "race");
    const inverted = variant.winConditions.some((w) => w.kind === "antichess");
    let score = 0;
    let royalCount = 0;
    for (let y = 0; y < state.board.length; y++) {
      const row = state.board[y];
      for (let x = 0; x < row.length; x++) {
        const id = row[x];
        if (!id) continue;
        const inst = state.pieces[id];
        const piece = state.pieceTypes[inst.typeId];
        if (!piece) continue;
        const mine = inst.team === teamId;
        const sign = mine ? 1 : -1;
        score += sign * piece.value * MATERIAL_SCALE * ((inst.lives ?? piece.lives ?? 1) / (piece.lives ?? 1));
        if (piece.flags.royal) {
          if (hillWins) {
            const nearest = Math.min(
              ...hill.map((c) => Math.max(Math.abs(c.x - x), Math.abs(c.y - y)))
            );
            score += sign * Math.max(0, 1 - nearest / hillScale) * 90;
          }
          if (raceWins) {
            const progress2 = forward[inst.team] === "down" ? y / span : (span - y) / span;
            score += sign * progress2 * 300;
          }
          royalX[royalCount] = x;
          royalY[royalCount] = y;
          royalTeam[royalCount] = inst.team;
          royalCount += 1;
          continue;
        }
        const progress = forward[inst.team] === "down" ? y / span : (span - y) / span;
        score += sign * progress * progress * Math.min(piece.value, 3) * 30;
        const dist = Math.hypot(x - centerX, y - centerY) / maxDist;
        score += sign * (1 - dist) * Math.min(piece.value, 3) * 12;
        if (inst.hasMoved) score += sign * 10;
      }
    }
    for (const inst of Object.values(state.pieces)) {
      if (!inst.displaced) continue;
      const piece = state.pieceTypes[inst.typeId];
      if (!piece) continue;
      const sign = inst.team === teamId ? 1 : -1;
      score += sign * piece.value * MATERIAL_SCALE * ((inst.lives ?? piece.lives ?? 1) / (piece.lives ?? 1)) * 0.9;
    }
    if (state.hands) {
      for (const team of variant.teams) {
        const hand = state.hands[team.id];
        if (!hand) continue;
        const sign = team.id === teamId ? 1 : -1;
        for (const typeId in hand) {
          const count = hand[typeId] ?? 0;
          if (!count) continue;
          const piece = state.pieceTypes[typeId];
          if (!piece) continue;
          score += sign * count * piece.value * MATERIAL_SCALE;
        }
      }
    }
    for (let i = 0; i < royalCount; i++) {
      const nearest = Math.min(4, nearestEnemy(state, royalX[i], royalY[i], royalTeam[i]));
      const sign = royalTeam[i] === teamId ? -1 : 1;
      score += sign * (4 - nearest) * 30;
    }
    if (threeCheck2 && state.checks) {
      for (const team of variant.teams) {
        const given = (state.checks[team.id] ?? 0) * 60;
        score += team.id === teamId ? given : -given;
      }
    }
    if (options.fast) {
      const checked = controlledTeamId(state.variant, state.turn);
      if (isInCheck(state, checked)) score += checked === teamId ? -90 : 90;
      return inverted ? -score : score;
    }
    const scans = /* @__PURE__ */ new Map();
    for (const team of variant.teams) scans.set(team.id, scanSide(state, team.id));
    let myMobility = 0;
    let theirMobility = 0;
    for (const team of variant.teams) {
      const scan = scans.get(team.id);
      if (!scan) continue;
      if (team.id === teamId) myMobility += scan.mobility;
      else theirMobility += scan.mobility;
    }
    score += (myMobility - theirMobility) * 1.5;
    if (isInCheck(state, teamId)) score -= 90;
    for (const other of variant.teams) {
      if (other.id === teamId) continue;
      if (isInCheck(state, other.id)) score += 90;
    }
    const myScan = scans.get(teamId);
    if (myScan) {
      const enemyScan = { mobility: 0, attacks: /* @__PURE__ */ new Map() };
      for (const team of variant.teams) {
        if (team.id === teamId) continue;
        const scan = scans.get(team.id);
        if (scan) mergeInto(enemyScan, scan);
      }
      score += threatScore(state, teamId, myScan, enemyScan);
    }
    return inverted ? -score : score;
  }

  // src/engine/ai/book.ts
  var LINES = [
    // The open game and the Ruy Lopez and Italian that follow it.
    ["e4", "e5", "Nf3"],
    ["e4", "e5", "Nf3", "Nc6"],
    ["e4", "e5", "Nf3", "Nf6"],
    ["e4", "e5", "Nf3", "Nc6", "Bb5"],
    ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6"],
    ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6", "Ba4"],
    ["e4", "e5", "Nf3", "Nc6", "Bb5", "Nf6"],
    ["e4", "e5", "Nf3", "Nc6", "Bc4"],
    ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5"],
    ["e4", "e5", "Nf3", "Nc6", "d4"],
    ["e4", "e5", "Nf3", "Nf6", "Nxe5"],
    // The Sicilian.
    ["e4", "c5"],
    ["e4", "c5", "Nf3"],
    ["e4", "c5", "Nf3", "d6"],
    ["e4", "c5", "Nf3", "Nc6"],
    ["e4", "c5", "Nf3", "e6"],
    ["e4", "c5", "Nf3", "d6", "d4"],
    ["e4", "c5", "Nf3", "d6", "d4", "cxd4"],
    ["e4", "c5", "Nf3", "d6", "d4", "cxd4", "Nxd4"],
    ["e4", "c5", "c3"],
    // The French and the Caro-Kann.
    ["e4", "e6"],
    ["e4", "e6", "d4"],
    ["e4", "e6", "d4", "d5"],
    ["e4", "e6", "d4", "d5", "Nc3"],
    ["e4", "e6", "d4", "d5", "e5"],
    ["e4", "c6"],
    ["e4", "c6", "d4"],
    ["e4", "c6", "d4", "d5"],
    ["e4", "c6", "d4", "d5", "Nc3"],
    ["e4", "c6", "d4", "d5", "e5"],
    ["e4", "c6", "d4", "d5", "exd5"],
    // Queen's pawn openings.
    ["d4"],
    ["d4", "d5"],
    ["d4", "Nf6"],
    ["d4", "d5", "c4"],
    ["d4", "d5", "c4", "e6"],
    ["d4", "d5", "c4", "c6"],
    ["d4", "d5", "c4", "dxc4"],
    ["d4", "d5", "c4", "e6", "Nc3"],
    ["d4", "d5", "c4", "e6", "Nc3", "Nf6"],
    ["d4", "d5", "c4", "c6", "Nf3"],
    ["d4", "Nf6", "c4"],
    ["d4", "Nf6", "c4", "e6"],
    ["d4", "Nf6", "c4", "g6"],
    ["d4", "Nf6", "c4", "e6", "Nc3"],
    ["d4", "Nf6", "c4", "g6", "Nc3"],
    // Flank openings.
    ["Nf3"],
    ["Nf3", "d5"],
    ["Nf3", "Nf6"],
    ["c4"],
    ["c4", "e5"],
    ["c4", "Nf6"]
  ];
  var root = null;
  function book() {
    if (root) return root;
    root = { moves: /* @__PURE__ */ new Set(), next: /* @__PURE__ */ new Map() };
    for (const line of LINES) {
      let node = root;
      for (const san of line) {
        node.moves.add(san);
        let child = node.next.get(san);
        if (!child) {
          child = { moves: /* @__PURE__ */ new Set(), next: /* @__PURE__ */ new Map() };
          node.next.set(san, child);
        }
        node = child;
      }
    }
    return root;
  }
  function sanOf(state, move) {
    const next = applyMove(state, move, { compute: false });
    return sanFor(state, move, next);
  }
  function bookMove(state, seed = 0) {
    if (state.variant.id !== "classic" && state.variant.id !== "spinning") return null;
    let node = book();
    for (const record of state.moveHistory) {
      if (!record.san) return null;
      const child = node.next.get(record.san);
      if (!child) return null;
      node = child;
    }
    if (!node.moves.size) return null;
    const wanted = new Set([...node.moves].map((san) => san.replace(/[+#!?]/g, "")));
    const candidates = legalMovesForTeam(state, state.turn).filter(
      (move) => wanted.has(sanOf(state, move).replace(/[+#!?]/g, ""))
    );
    if (!candidates.length) return null;
    const pick = Math.floor(mulberry32(seed)() * candidates.length);
    return candidates[pick] ?? null;
  }

  // src/engine/ai/hash.ts
  var enPassantSensitive = (state) => enPassantRight(state) !== null;
  var TABLE_BITS = 17;
  var TABLE_SIZE = 1 << TABLE_BITS;
  var indexCache = /* @__PURE__ */ new WeakMap();
  function mix(hash, value) {
    let h = hash ^ (value | 0);
    h = Math.imul(h, 16777619);
    return h ^ h >>> 15;
  }
  function hashName(name) {
    let h = 2166136261;
    for (let i = 0; i < name.length; i++) {
      h = Math.imul(h ^ name.charCodeAt(i), 16777619);
    }
    return h ^ h >>> 15;
  }
  function indicesFor(variant) {
    const cached = indexCache.get(variant);
    if (cached) return cached;
    const types = /* @__PURE__ */ new Map();
    variant.pieceTypes.forEach((piece, i) => types.set(piece.id, i));
    const teams = /* @__PURE__ */ new Map();
    variant.teams.forEach((team, i) => teams.set(team.id, i));
    let seed = 2166136261;
    const text = JSON.stringify(variant);
    for (let i = 0; i < text.length; i++) {
      seed = Math.imul(seed ^ text.charCodeAt(i), 16777619);
    }
    seed = seed ^ seed >>> 15;
    const indices = { types, teams, seed };
    indexCache.set(variant, indices);
    return indices;
  }
  function hashPosition(state, out2) {
    const { variant } = state;
    const indices = indicesFor(variant);
    let h1 = indices.seed;
    let h2 = ~indices.seed;
    const board = state.board;
    for (let y = 0; y < board.length; y++) {
      const row = board[y];
      for (let x = 0; x < row.length; x++) {
        const id = row[x];
        if (!id) {
          h1 = mix(h1, 0);
          h2 = mix(h2, 0);
          continue;
        }
        const inst = state.pieces[id];
        const type = (indices.types.get(inst.typeId) ?? 0) * 8 + 1;
        const team = indices.teams.get(inst.team) ?? 0;
        h1 = mix(h1, type + team * 64);
        h2 = mix(h2, type * 4 + team);
        const lives = inst.lives ?? state.pieceTypes[inst.typeId]?.lives ?? 1;
        h1 = mix(h1, lives);
        h2 = mix(h2, lives);
        if (variant.rules?.includes("turning")) {
          const orientation = inst.orientation ?? 0;
          h1 = mix(h1, orientation + 49);
          h2 = mix(h2, orientation);
        }
        if (inst.staggered) {
          h1 = mix(h1, 1294048167);
          h2 = mix(h2, 379832671);
          if (inst.staggerRecovered) {
            h1 = mix(h1, 1923964987);
            h2 = mix(h2, 958391333);
          }
        }
        if (inst.hasMoved) {
          h1 = mix(h1, 1542469173);
          h2 = mix(h2, 668265263);
        }
      }
    }
    if (variant.rules?.includes("turning") || variant.pieceTypes.some((piece) => piece.flags.random)) {
      const seed = state.randomSeed ?? variant.randomSeed ?? 1;
      h1 = mix(h1, seed);
      h2 = mix(h2, seed);
    }
    for (const inst of Object.values(state.pieces)) {
      if (!inst.displaced) continue;
      const type = (indices.types.get(inst.typeId) ?? 0) * 8 + 1;
      const team = indices.teams.get(inst.team) ?? 0;
      const lives = inst.lives ?? state.pieceTypes[inst.typeId]?.lives ?? 1;
      h1 = mix(h1, type + team * 64 + lives * 512);
      h2 = mix(h2, type * 4 + team + lives);
      h1 = mix(h1, inst.displaced.x * 256 + inst.displaced.y + 27937);
      h2 = mix(h2, inst.displaced.x * 64 + inst.displaced.y);
      if (inst.staggered) {
        h1 = mix(h1, 1294048167);
        h2 = mix(h2, 379832671);
      }
    }
    const turn = indices.teams.get(state.turn) ?? 0;
    h1 = mix(h1, turn + 256);
    h2 = mix(h2, turn);
    const roll = state.roll;
    if (roll) {
      h1 = mix(h1, roll.value * 16 + (hashName(roll.pieceId) & 65535));
      h2 = mix(h2, roll.value);
    }
    for (const team of variant.teams) {
      h1 = mix(h1, (state.scores[team.id] ?? 0) | 0);
      h2 = mix(h2, (state.scores[team.id] ?? 0) | 0);
    }
    if (state.checks) {
      for (const team of variant.teams) {
        const given = state.checks[team.id] ?? 0;
        h1 = mix(h1, given * 7 + 20973);
        h2 = mix(h2, given);
      }
    }
    if (state.hands) {
      for (const team of variant.teams) {
        const hand = state.hands[team.id];
        if (!hand) continue;
        for (const piece of variant.pieceTypes) {
          const count = hand[piece.id] ?? 0;
          if (!count) continue;
          const type = (indices.types.get(piece.id) ?? 0) * 8 + 1;
          h1 = mix(h1, type * 16 + count);
          h2 = mix(h2, count * 131 + type);
        }
      }
    }
    const last = state.moveHistory[state.moveHistory.length - 1];
    if (last) {
      const dx = last.move.finalTo.x - last.move.from.x;
      const dy = last.move.finalTo.y - last.move.from.y;
      if (Math.abs(dx) + Math.abs(dy) === 2) {
        h1 = mix(h1, last.move.from.x * 256 + last.move.from.y + 8192);
        h2 = mix(h2, last.move.to.x * 64 + last.move.to.y);
      }
    }
    out2.slot = h1 >>> 0 & TABLE_SIZE - 1;
    out2.check = h2 | 0;
  }

  // src/engine/ai/score.ts
  var MATE = 1e6;
  var isMateScore = (score) => Math.abs(score) >= MATE - 1e3;

  // src/engine/ai/search.ts
  var LEVELS = {
    casual: {
      label: "Casual",
      hint: "Looks one move ahead and blunders now and then. Fine for learning the rules.",
      maxDepth: 1,
      timeBudgetMs: 300,
      quiescence: 0,
      slop: 120,
      randomness: 0.25,
      randomSlop: Infinity,
      minThinkMs: 350
    },
    normal: {
      label: "Normal",
      hint: "Looks a few moves ahead and prefers safe moves.",
      maxDepth: 3,
      timeBudgetMs: 900,
      quiescence: 2,
      slop: 25,
      randomness: 0.05,
      randomSlop: 100,
      minThinkMs: 450
    },
    strong: {
      label: "Strong",
      hint: "Searches as deep as the clock allows and punishes loose pieces.",
      maxDepth: 6,
      timeBudgetMs: 2200,
      quiescence: 3,
      slop: 0,
      randomness: 0,
      randomSlop: 0,
      minThinkMs: 500
    }
  };
  var packSquares = (a, b) => a * 65536 + b;
  var EXACT = 1;
  var LOWER = 2;
  var UPPER = 3;
  var TranspositionTable = class {
    constructor() {
      /** Whether the slot holds the position it is asked about. */
      __publicField(this, "check", new Int32Array(TABLE_SIZE));
      /** How deep the position was searched. */
      __publicField(this, "depth", new Int16Array(TABLE_SIZE));
      /** What the search found. */
      __publicField(this, "score", new Int32Array(TABLE_SIZE));
      /** Whether the score is exact, a lower bound or an upper bound. */
      __publicField(this, "flag", new Int8Array(TABLE_SIZE));
      /** The move the search liked best, as the square it starts and ends on. */
      __publicField(this, "from", new Int16Array(TABLE_SIZE));
      __publicField(this, "to", new Int16Array(TABLE_SIZE));
      /** Which round of the search wrote the entry. */
      __publicField(this, "age", new Int32Array(TABLE_SIZE));
      __publicField(this, "round", 0);
    }
    /** Starts a new round. Entries from older rounds may be replaced. */
    beginRound() {
      this.round += 1;
    }
    /** Empties the table. */
    clear() {
      this.check.fill(0);
      this.depth.fill(0);
      this.score.fill(0);
      this.flag.fill(0);
      this.from.fill(0);
      this.to.fill(0);
      this.age.fill(0);
      this.round = 0;
    }
    /**
     * What is known about a position, or null when it is not in the table.
     */
    probe(slot, check, depth) {
      if (this.check[slot] !== check) return null;
      if (this.depth[slot] < depth) {
        return { score: this.score[slot], flag: 0, from: this.from[slot], to: this.to[slot] };
      }
      return {
        score: this.score[slot],
        flag: this.flag[slot],
        from: this.from[slot],
        to: this.to[slot]
      };
    }
    store(slot, check, depth, score, flag, from, to) {
      if (this.check[slot] === check && this.depth[slot] > depth && this.age[slot] === this.round) {
        return;
      }
      this.check[slot] = check;
      this.depth[slot] = depth;
      this.score[slot] = score;
      this.flag[slot] = flag;
      this.from[slot] = from;
      this.to[slot] = to;
      this.age[slot] = this.round;
    }
  };
  var table = new TranspositionTable();
  function royalTeamsOf(variant) {
    const royalIds = new Set(variant.pieceTypes.filter((p) => p.flags.royal).map((p) => p.id));
    return variant.teams.filter((t) => variant.setup.some((s) => s.team === t.id && royalIds.has(s.typeId))).map((t) => t.id);
  }
  var diceVariants = /* @__PURE__ */ new WeakMap();
  function variantHasDice(variant) {
    let flag = diceVariants.get(variant);
    if (flag === void 0) {
      flag = variant.pieceTypes.some((piece) => piece.flags.dice);
      diceVariants.set(variant, flag);
    }
    return flag;
  }
  function allLegalMoves(state) {
    const out2 = [];
    const dicePieces = variantHasDice(state.variant) ? Object.values(state.pieces).filter(
      (p) => p.team === controlledTeamId(state.variant, state.turn) && state.pieceTypes[p.typeId]?.flags.dice
    ) : [];
    const rolledStates = dicePieces.length ? dicePieces.flatMap(
      (piece) => Array.from({ length: DICE_SIDES }, (_, i) => i + 1).map((value) => ({
        ...state,
        roll: { pieceId: piece.id, value }
      }))
    ) : [state];
    const seen = /* @__PURE__ */ new Set();
    for (const rolled of rolledStates) {
      for (const option of legalMovesForTeam(rolled, controlledTeamId(rolled.variant, state.turn), { search: true })) {
        const choices = option.promotionOptions;
        if (choices && choices.length > 1) {
          for (const typeId of choices) {
            const move = { ...option, promotionTypeId: typeId };
            const key2 = `${move.pieceId}|${move.finalTo.x},${move.finalTo.y}|${typeId}`;
            if (seen.has(key2)) continue;
            seen.add(key2);
            out2.push(move);
          }
          continue;
        }
        const key = `${option.pieceId}|${option.finalTo.x},${option.finalTo.y}|${option.roll ?? 0}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out2.push(option);
      }
    }
    return out2;
  }
  function captureMoves(state) {
    return allLegalMoves(state).filter((move) => !!move.capturedId || !!move.promotionTypeId);
  }
  function squaresOf(move, width) {
    const from = move.from.y * width + move.from.x;
    const to = move.finalTo.y * width + move.finalTo.x;
    return { from, to };
  }
  function moveWeight(move, state) {
    let score = 0;
    if (move.capturedId) {
      const victim = state.pieces[move.capturedId];
      const victimPiece = victim ? state.pieceTypes[victim.typeId] : void 0;
      const attacker = state.pieces[move.pieceId];
      const attackerPiece = attacker ? state.pieceTypes[attacker.typeId] : void 0;
      score += 1e5 + (victimPiece?.value ?? 0) * 100 - (attackerPiece?.value ?? 0);
    }
    if (move.promotionTypeId) score += 9e5;
    if (move.castle) score += 2500;
    return score;
  }
  function orderMoves(moves, state, ctx, ply) {
    if (moves.length < 2) return moves;
    const width = state.variant.board.width;
    const killers = ctx.killers[ply];
    const weights = new Array(moves.length);
    for (let i = 0; i < moves.length; i++) {
      const move = moves[i];
      const { from, to } = squaresOf(move, width);
      let score = moveWeight(move, state);
      if (ctx.ttMove && ctx.ttMove.from === from && ctx.ttMove.to === to) {
        weights[i] = 1e7;
        continue;
      }
      if (!move.capturedId && !move.promotionTypeId) {
        if (killers) {
          for (const killer of killers) {
            if (killer && killer.from === from && killer.to === to) {
              score += 8e5;
              break;
            }
          }
        }
        const history = ctx.history.get(packSquares(from, to));
        if (history) score += Math.min(history, 7e5);
      }
      weights[i] = score;
    }
    const order = moves.map((_, i) => i);
    order.sort((a, b) => weights[b] - weights[a]);
    return order.map((i) => moves[i]);
  }
  function sideScore(state, ctx) {
    const base = evaluate(state, ctx.team, { fast: true });
    return state.turn === ctx.team ? base : -base;
  }
  function terminalScore(state, ply, ctx) {
    if (ctx.centerWins) {
      for (const team of ctx.teams) {
        if (!royalOnCentre(state, team)) continue;
        return team === state.turn ? MATE - ply : -MATE + ply;
      }
    }
    if (ctx.kingCaptureWins) {
      if (ctx.royalTeams.includes(state.turn) && !teamHasRoyal(state, state.turn)) return -MATE + ply;
      for (const team of ctx.teams) {
        if (team === state.turn || !ctx.royalTeams.includes(team)) continue;
        if (!teamHasRoyal(state, team)) return MATE - ply;
      }
    }
    if (ctx.threeCheckWins && state.checks) {
      for (const team of ctx.teams) {
        if ((state.checks[team] ?? 0) < 3) continue;
        return team === state.turn ? MATE - ply : -MATE + ply;
      }
    }
    if (ctx.antichessWins && !teamHasPieces(state, state.turn)) return MATE - ply;
    if (ctx.eliminationWins) {
      if (!teamHasPieces(state, state.turn)) return -MATE + ply;
      for (const team of ctx.teams) {
        if (team === state.turn) continue;
        if (!teamHasPieces(state, team)) return MATE - ply;
      }
    }
    if (ctx.raceWins) {
      const [first, second] = ctx.teams;
      const firstOn = !!first && royalOnFarRank(state, first);
      const secondOn = !!second && royalOnFarRank(state, second);
      if (firstOn && secondOn) return 0;
      if (secondOn) return second === state.turn ? MATE - ply : -MATE + ply;
      if (firstOn && state.turn === first) return MATE - ply;
    }
    return null;
  }
  function outOfTime(ctx) {
    if (ctx.aborted) return true;
    if (ctx.nodes % 128 !== 0) return false;
    if (performance.now() >= ctx.deadline) {
      ctx.aborted = true;
      return true;
    }
    return false;
  }
  function toStored(score, ply) {
    if (isMateScore(score)) return score + ply;
    return score;
  }
  function fromStored(stored, ply) {
    if (isMateScore(stored)) return stored - ply;
    return stored;
  }
  function quiesce(state, alpha, beta, ply, depth, ctx) {
    ctx.nodes += 1;
    if (outOfTime(ctx)) return alpha;
    const terminal = terminalScore(state, ply, ctx);
    if (terminal !== null) return terminal;
    const pass = staggerPass(state);
    if (pass) {
      const next = applyMove(state, pass, { compute: false, search: true });
      return -quiesce(next, -beta, -alpha, ply + 1, depth - 1, ctx);
    }
    const stand = sideScore(state, ctx);
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    if (depth <= 0) return alpha;
    for (const move of orderMoves(captureMoves(state), state, ctx, ply)) {
      const next = applyMove(state, move, { compute: false, search: true });
      const score = -quiesce(next, -beta, -alpha, ply + 1, depth - 1, ctx);
      if (ctx.aborted) return alpha;
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }
    return alpha;
  }
  function negamax(state, depth, alpha, beta, ply, ctx) {
    ctx.nodes += 1;
    if (outOfTime(ctx)) return alpha;
    const terminal = terminalScore(state, ply, ctx);
    if (terminal !== null) return terminal;
    const sensitive = enPassantSensitive(state);
    hashPosition(state, ctx.fingerprint);
    const slot = ctx.fingerprint.slot;
    const check = ctx.fingerprint.check;
    const hit = sensitive ? null : ctx.tt.probe(slot, check, depth);
    const width = state.variant.board.width;
    let bestMove = -1;
    let bestTo = -1;
    if (hit) {
      const known = fromStored(hit.score, ply);
      if (hit.flag === EXACT) return known;
      if (hit.flag === LOWER && known >= beta) return known;
      if (hit.flag === UPPER && known <= alpha) return known;
      bestMove = hit.from;
      bestTo = hit.to;
    }
    ctx.ttMove = bestMove >= 0 ? { from: bestMove, to: bestTo } : null;
    const moves = allLegalMoves(state);
    if (moves.length === 0) {
      if (ctx.antichessWins) return MATE - ply;
      if (ctx.raceWins) {
        const [first, second] = ctx.teams;
        const firstOn = !!first && royalOnFarRank(state, first);
        const secondOn = !!second && royalOnFarRank(state, second);
        if (firstOn && secondOn) return 0;
        if (secondOn) return second === state.turn ? MATE - ply : -MATE + ply;
        if (firstOn && state.turn !== first) return -MATE + ply;
      }
      if (ctx.checkmateWins && isInCheck(state, controlledTeamId(state.variant, state.turn))) return -MATE + ply;
      return 0;
    }
    if (depth <= 0) return quiesce(state, alpha, beta, ply, ctx.quiescence, ctx);
    const originalAlpha = alpha;
    let best = -Infinity;
    let bestMoveUsed = -1;
    let bestToUsed = -1;
    const ordered = orderMoves(moves, state, ctx, ply);
    for (let i = 0; i < ordered.length; i++) {
      const move = ordered[i];
      const next = applyMove(state, move, { compute: false, search: true });
      let score;
      if (reachedPointTarget(state, next, ctx)) {
        score = MATE - ply;
      } else if (i === 0) {
        score = -negamax(next, depth - 1, -beta, -alpha, ply + 1, ctx);
      } else {
        const quiet = !move.capturedId && !move.promotionTypeId;
        const reduced = quiet && i >= 3 && depth >= 3 ? 1 : 0;
        score = -negamax(next, depth - 1 - reduced, -alpha - 1, -alpha, ply + 1, ctx);
        if (score > alpha && score < beta) {
          if (reduced) {
            score = -negamax(next, depth - 1, -alpha - 1, -alpha, ply + 1, ctx);
          }
          if (score > alpha && score < beta) {
            score = -negamax(next, depth - 1, -beta, -alpha, ply + 1, ctx);
          }
        }
      }
      if (ctx.aborted) return best === -Infinity ? 0 : best;
      if (score > best) {
        best = score;
        const line = [move];
        const child = ctx.pv[ply + 1];
        if (child) line.push(...child);
        ctx.pv[ply] = line;
        const squares = squaresOf(move, width);
        bestMoveUsed = squares.from;
        bestToUsed = squares.to;
      }
      if (best > alpha) alpha = best;
      if (alpha >= beta) {
        if (!move.capturedId && !move.promotionTypeId) {
          const killers = ctx.killers[ply] ?? (ctx.killers[ply] = [null, null]);
          killers[1] = killers[0];
          killers[0] = { from: bestMoveUsed, to: bestToUsed };
          const key = packSquares(bestMoveUsed, bestToUsed);
          ctx.history.set(key, (ctx.history.get(key) ?? 0) + depth * depth);
        }
        break;
      }
    }
    if (!sensitive) {
      const flag = best <= originalAlpha ? UPPER : best >= beta ? LOWER : EXACT;
      ctx.tt.store(slot, check, depth, toStored(best, ply), flag, bestMoveUsed, bestToUsed);
    }
    return best;
  }
  function reachedPointTarget(state, next, ctx) {
    if (ctx.pointTarget === null) return false;
    const mover = state.turn;
    return (next.scores[mover] ?? 0) >= ctx.pointTarget;
  }
  function searchRoot(state, depth, ctx) {
    const results = [];
    let alpha = -Infinity;
    const ordered = orderMoves(allLegalMoves(state), state, ctx, 0);
    for (let i = 0; i < ordered.length; i++) {
      const move = ordered[i];
      if (ctx.exclude?.has(moveKey(move))) continue;
      const next = applyMove(state, move, { compute: false, search: true });
      let score;
      if (reachedPointTarget(state, next, ctx)) {
        score = MATE - 1;
      } else if (i === 0) {
        score = -negamax(next, depth - 1, -Infinity, Infinity, 1, ctx);
      } else {
        score = -negamax(next, depth - 1, -Infinity, -alpha, 1, ctx);
        if (score > alpha) {
          score = -negamax(next, depth - 1, -Infinity, Infinity, 1, ctx);
        }
      }
      results.push({ move, score });
      if (score > alpha) alpha = score;
      if (ctx.aborted) break;
    }
    return results;
  }
  function immediateMate(state, ctx) {
    if (!ctx.checkmateWins) return null;
    for (const move of allLegalMoves(state)) {
      if (ctx.exclude?.has(moveKey(move))) continue;
      const next = applyMove(state, move, { compute: false, search: true });
      const defender = controlledTeamId(next.variant, next.turn);
      if (hasAnyLegalMove(next, defender)) continue;
      if (!isInCheck(next, defender)) continue;
      return move;
    }
    return null;
  }
  function searchBestMove(state, options) {
    const profile = LEVELS[options.level];
    const started = performance.now();
    const ctx = {
      team: options.team,
      deadline: started + (options.timeBudgetMs ?? profile.timeBudgetMs),
      nodes: 0,
      aborted: false,
      quiescence: profile.quiescence,
      pointTarget: null,
      checkmateWins: false,
      eliminationWins: false,
      kingCaptureWins: false,
      centerWins: false,
      threeCheckWins: false,
      antichessWins: false,
      raceWins: false,
      teams: state.variant.teams.map((t) => t.id),
      royalTeams: royalTeamsOf(state.variant),
      pv: [],
      exclude: options.exclude?.length ? new Set(options.exclude) : void 0,
      tt: table,
      fingerprint: { slot: 0, check: 0 },
      ttMove: null,
      killers: [],
      history: /* @__PURE__ */ new Map()
    };
    for (const condition of state.variant.winConditions) {
      if (condition.kind === "points") ctx.pointTarget = condition.threshold ?? Infinity;
      if (condition.kind === "checkmate") ctx.checkmateWins = true;
      if (condition.kind === "elimination") ctx.eliminationWins = true;
      if (condition.kind === "kingCapture") ctx.kingCaptureWins = true;
      if (condition.kind === "center") ctx.centerWins = true;
      if (condition.kind === "threeCheck") ctx.threeCheckWins = true;
      if (condition.kind === "antichess") ctx.antichessWins = true;
      if (condition.kind === "race") ctx.raceWins = true;
    }
    const random = mulberry32(options.seed ?? Math.floor(Math.random() * 1e9));
    let rootResults = [];
    let depth = 0;
    if (!options.analyze) {
      const fromBook = bookMove(state, options.seed ?? 0);
      if (fromBook && !options.exclude?.includes(moveKey(fromBook))) {
        return {
          move: fromBook,
          score: 0,
          line: [fromBook],
          depth: 0,
          nodes: 0,
          elapsedMs: performance.now() - started,
          book: true
        };
      }
    }
    ctx.tt.beginRound();
    const mate = immediateMate(state, ctx);
    if (mate) {
      return {
        move: mate,
        score: MATE - 1,
        line: [mate],
        depth: 1,
        nodes: ctx.nodes,
        elapsedMs: performance.now() - started
      };
    }
    for (let d = 1; d <= profile.maxDepth; d++) {
      const results = searchRoot(state, d, ctx);
      if (ctx.aborted || !results.length) break;
      rootResults = results;
      depth = d;
      if (performance.now() >= ctx.deadline) break;
    }
    if (!rootResults.length) {
      const all = allLegalMoves(state);
      const fallback = all.filter((m) => !ctx.exclude?.has(moveKey(m)));
      const pool = fallback.length ? fallback : all;
      return {
        move: pool.length ? pool[0] : null,
        score: 0,
        line: pool.length ? [pool[0]] : [],
        depth: 0,
        nodes: ctx.nodes,
        elapsedMs: performance.now() - started
      };
    }
    const sorted = rootResults.slice().sort((a, b) => b.score - a.score);
    let chosen = sorted[0];
    const wantsRandom = !options.analyze && profile.randomness > 0 && random() < profile.randomness;
    if (wantsRandom && profile.randomSlop === Infinity) {
      const any = allLegalMoves(state).filter((m) => !ctx.exclude?.has(moveKey(m)));
      if (any.length) chosen = { move: any[Math.floor(random() * any.length)], score: 0 };
    } else if (wantsRandom || !options.analyze && profile.slop > 0 && sorted.length > 1) {
      const shortlist = sorted.slice(0, wantsRandom ? 10 : 6);
      ctx.aborted = false;
      ctx.deadline = performance.now() + 600;
      const exact = shortlist.map((entry) => ({
        move: entry.move,
        score: scoreMove(state, entry.move, depth, ctx)
      }));
      const best = exact.reduce((a, b) => b.score > a.score ? b : a);
      const limit = wantsRandom ? profile.randomSlop : profile.slop;
      const pool = exact.filter((entry) => entry.score >= best.score - limit);
      chosen = pool[Math.floor(random() * pool.length)];
    }
    return {
      move: chosen.move,
      score: chosen.score,
      line: ctx.pv[0] ?? [chosen.move],
      depth,
      nodes: ctx.nodes,
      elapsedMs: performance.now() - started
    };
  }
  function scoreMove(state, move, depth, ctx) {
    const next = applyMove(state, move, { compute: false, search: true });
    if (reachedPointTarget(state, next, ctx)) return MATE - 1;
    if (depth <= 0) return sideScore(next, ctx);
    return -negamax(next, depth - 1, -Infinity, Infinity, 1, ctx);
  }

  // ios/engine-entry.mjs
  if (!globalThis.performance) {
    globalThis.performance = { now: () => Date.now() };
  }
  var parse = (json) => JSON.parse(json);
  var out = (value) => JSON.stringify(value);
  function templateById(id) {
    return TEMPLATES.find((template) => template.id === id) ?? TEMPLATES[0];
  }
  function legalMoveFor(state, wanted) {
    const controlled = controlledTeamId(state.variant, state.turn);
    if (!wanted.drop) {
      const id = state.board[wanted.from.y]?.[wanted.from.x];
      const inst = id ? state.pieces[id] : void 0;
      if (!inst || inst.team !== controlled) return null;
    }
    const pool = wanted.drop ? dropOptions(state, controlled).map((option) => option.move) : getLegalMoves(state, wanted.from.x, wanted.from.y);
    return pool.find((move) => intentMatches(move, wanted)) ?? null;
  }
  function vectorSet(name) {
    if (name === "orth") return ORTH;
    if (name === "diag") return DIAG;
    if (name === "knight") return KNIGHT;
    if (name === "forward") return [{ x: 0, y: -1 }];
    if (name === "pawnCapture") return [{ x: -1, y: -1 }, { x: 1, y: -1 }];
    return ALL8;
  }
  function patternFor(spec, capture = false) {
    const movement = capture ? spec.captureMovement || spec.movement : spec.movement;
    const vectors = vectorSet(movement);
    const stepLike = movement === "king" || movement === "knight" || movement === "forward" || movement === "pawnCapture";
    if (stepLike) return [leaper(vectors)];
    return [slider(vectors, spec.range ?? 0)];
  }
  function finish(state) {
    return {
      state,
      check: isInCheck(state, state.turn),
      lastRecord: state.moveHistory[state.moveHistory.length - 1] ?? null
    };
  }
  globalThis.GoonIOS = {
    templates() {
      return out(TEMPLATES.map(({ id, name, description }) => ({ id, name, description })));
    },
    createGame(templateId) {
      const template = templateById(templateId);
      let variant = template.build();
      if (template.freshSetup) variant = template.freshSetup(variant);
      return out(finish(createInitialState(variant)));
    },
    blankVariant(width, height) {
      return out(blankVariant(width, height));
    },
    makePiece(specJson) {
      const spec = parse(specJson);
      const move = patternFor(spec);
      const capture = spec.captureMovement === "same" || !spec.captureMovement ? [] : patternFor(spec, true);
      if (spec.pawnCharge) {
        const charge = slider([{ x: 0, y: -1 }], 2);
        charge.firstMoveOnly = true;
        move.push(charge);
      }
      const piece = {
        id: spec.id,
        name: spec.name,
        icon: spec.icon ?? "custom",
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
          predator: !!spec.flags?.predator
        },
        effects: [],
        promotion: null
      };
      return out(piece);
    },
    createCustomGame(variantJson) {
      return out(finish(createInitialState(parse(variantJson))));
    },
    legalMoves(stateJson, x, y) {
      return out(getLegalMoves(parse(stateJson), x, y));
    },
    dropMoves(stateJson, typeId) {
      const state = parse(stateJson);
      const controlled = controlledTeamId(state.variant, state.turn);
      const moves = dropOptions(state, controlled).map((option) => option.move).filter((move) => !typeId || move.drop?.typeId === typeId);
      return out(moves);
    },
    passMove(stateJson) {
      return out(staggerPass(parse(stateJson)) ?? null);
    },
    rollDice(stateJson, pieceId) {
      const state = parse(stateJson);
      const value = 1 + Math.floor(Math.random() * DICE_SIDES);
      return out(finish({ ...state, roll: { pieceId, value } }));
    },
    applyMove(stateJson, moveJson) {
      const state = parse(stateJson);
      const move = parse(moveJson);
      const next = applyMove(state, move, { san: true });
      return out(finish(rollRandomPieces(next, move.pieceId)));
    },
    botMove(stateJson, level, seed, timeBudgetMs) {
      const state = parse(stateJson);
      const result = searchBestMove(state, {
        team: state.turn,
        level,
        seed,
        timeBudgetMs: timeBudgetMs || void 0
      });
      const move = result.move ? legalMoveFor(state, result.move) : null;
      return out({
        move,
        score: result.score,
        depth: result.depth,
        elapsedMs: result.elapsedMs,
        book: !!result.book
      });
    }
  };
})();
