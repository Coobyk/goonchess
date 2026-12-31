(() => {
  var __defProp = Object.defineProperty;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

  // ios/engine-polyfills.mjs
  if (!globalThis.performance) {
    globalThis.performance = { now: () => Date.now() };
  }
  if (!globalThis.TextEncoder) {
    globalThis.TextEncoder = class TextEncoder {
      encode(input = "") {
        const bytes = [];
        for (const char of String(input)) {
          let code = char.codePointAt(0);
          if (code < 128) bytes.push(code);
          else if (code < 2048) bytes.push(192 | code >> 6, 128 | code & 63);
          else if (code < 65536) bytes.push(224 | code >> 12, 128 | code >> 6 & 63, 128 | code & 63);
          else bytes.push(240 | code >> 18, 128 | code >> 12 & 63, 128 | code >> 6 & 63, 128 | code & 63);
        }
        return Uint8Array.from(bytes);
      }
    };
  }
  if (!globalThis.TextDecoder) {
    globalThis.TextDecoder = class TextDecoder {
      decode(input = new Uint8Array()) {
        const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
        const points = [];
        for (let i2 = 0; i2 < bytes.length; i2++) {
          const first = bytes[i2];
          if (first < 128) points.push(first);
          else if (first < 224) points.push((first & 31) << 6 | bytes[++i2] & 63);
          else if (first < 240) points.push((first & 15) << 12 | (bytes[++i2] & 63) << 6 | bytes[++i2] & 63);
          else points.push((first & 7) << 18 | (bytes[++i2] & 63) << 12 | (bytes[++i2] & 63) << 6 | bytes[++i2] & 63);
        }
        return String.fromCodePoint(...points);
      }
    };
  }
  if (!globalThis.btoa) {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    globalThis.btoa = (binary) => {
      let output = "";
      for (let i2 = 0; i2 < binary.length; i2 += 3) {
        const a = binary.charCodeAt(i2);
        const b = i2 + 1 < binary.length ? binary.charCodeAt(i2 + 1) : NaN;
        const c = i2 + 2 < binary.length ? binary.charCodeAt(i2 + 2) : NaN;
        output += alphabet[a >> 2] + alphabet[(a & 3) << 4 | (b || 0) >> 4];
        output += Number.isNaN(b) ? "=" : alphabet[(b & 15) << 2 | (c || 0) >> 6];
        output += Number.isNaN(c) ? "=" : alphabet[c & 63];
      }
      return output;
    };
    globalThis.atob = (encoded) => {
      const clean = String(encoded).replace(/=+$/, "");
      let output = "";
      for (let i2 = 0; i2 < clean.length; i2 += 4) {
        const chunk = [0, 1, 2, 3].map((offset) => alphabet.indexOf(clean[i2 + offset] ?? "A"));
        const bits = chunk[0] << 18 | chunk[1] << 12 | chunk[2] << 6 | chunk[3];
        output += String.fromCharCode(bits >> 16 & 255);
        if (i2 + 2 < clean.length) output += String.fromCharCode(bits >> 8 & 255);
        if (i2 + 3 < clean.length) output += String.fromCharCode(bits & 255);
      }
      return output;
    };
  }

  // src/engine/types.ts
  var BOARD_MAX = 16;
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
    const teamIndex = new Map(variant.teams.map((t, i2) => [t.id, i2]));
    const typeIndex = new Map(variant.pieceTypes.map((p, i2) => [p.id, i2]));
    const rows = [];
    for (let y = 0; y < state.board.length; y++) {
      let row = "";
      for (let x2 = 0; x2 < state.board[y].length; x2++) {
        const id = state.board[y][x2];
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
          return variant.pieceTypes.map((piece, i2) => ({ i: i2, count: hand[piece.id] ?? 0 })).filter((entry) => entry.count > 0).map((entry) => `${entry.i.toString(36)}x${entry.count.toString(36)}`).join(",");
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
      const x2 = state.board[y].indexOf(pieceId);
      if (x2 >= 0) return { x: x2, y };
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
  function inBounds(board, x2, y) {
    return x2 >= 0 && y >= 0 && x2 < board.width && y < board.height;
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
      for (let x2 = 0; x2 < width; x2++) {
        const index = y * width + x2;
        const tile = variant.board.tiles[y]?.[x2] ?? null;
        tiles[index] = tile;
        if (!tile) {
          blocking[index] = 1;
          portal[index] = -1;
          continue;
        }
        blocking[index] = tile.terrain === "void" || tile.terrain === "wall" ? 1 : 0;
        if (tile.terrain === "portal" || tile.terrain === "oneway") {
          const dest = tile.target ?? { x: width - 1 - x2, y: height - 1 - y };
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
  function tileAt(variant, x2, y) {
    const geo = geometryFor(variant);
    if (x2 < 0 || y < 0 || x2 >= geo.width || y >= geo.height) return null;
    return geo.tiles[y * geo.width + x2];
  }
  function teamById(variant, id) {
    return variant.teams.find((t) => t.id === id);
  }
  function squareName(variant, x2, y) {
    const file = String.fromCharCode(97 + x2);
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
  function positionAsStart(state) {
    const counts = { ...state.positionCounts ?? {} };
    if (!state.positionCounts && state.startKey) counts[state.startKey] = (counts[state.startKey] ?? 0) + 1;
    for (const record of state.moveHistory) {
      if (record.positionKey) counts[record.positionKey] = (counts[record.positionKey] ?? 0) + 1;
    }
    const priorMove = state.moveHistory[state.moveHistory.length - 1]?.move ?? state.priorMove;
    const draft = {
      ...cloneState(state),
      moveHistory: [],
      priorMove,
      positionCounts: counts,
      plyOffset: totalPly(state),
      roll: void 0
    };
    const key = positionKey(draft);
    counts[key] = Math.max(1, counts[key] ?? 0);
    draft.positionCounts = counts;
    draft.startKey = key;
    return draft;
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
  function movesFor(state, x2, y) {
    const { width, height } = state.variant.board;
    const seen = takeScratch(width * height);
    const moves = generateMoves(state, x2, y, seen);
    giveScratch();
    return moves;
  }
  function generateMoves(state, x2, y, seen) {
    const { variant } = state;
    const geo = geometryFor(variant);
    const atomic2 = variant.rules?.includes("atomic");
    const hypergamy = variant.rules?.includes("hypergamy");
    const pieceId = state.board[y]?.[x2];
    if (!pieceId) return [];
    const inst = state.pieces[pieceId];
    if (!inst) return [];
    const piece = state.pieceTypes[inst.typeId];
    if (!piece) return [];
    if (piece.flags.movesOnce && inst.hasMoved) return [];
    const moves = [];
    const from = { x: x2, y };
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
            push(x2 + v.x, y + v.y, mode, allowCapture);
            continue;
          }
          const max = pattern.maxRange > 0 ? pattern.maxRange : Math.max(variant.board.width, variant.board.height);
          const dashing = !!pattern.firstMoveOnly && (inst.orientation ?? 0) % 8 !== 0;
          for (let step = 1; step <= max; step++) {
            const tx = x2 + v.x * step;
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
      const enPassant = enPassantMove(state, x2, y, inst, piece, seen, forward);
      if (enPassant) moves.push(enPassant);
    }
    if (piece.flags.royal) {
      const castles = castlingMoves(state, x2, y, inst, piece);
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
  function castlingMoves(state, x2, y, inst, piece) {
    if (inst.hasMoved) return [];
    const geo = geometryFor(state.variant);
    const width = geo.width;
    if (width < 4) return [];
    if (state.variant.rules?.includes("noCastle")) return [];
    if (geo.tiles[y * width + x2]?.terrain !== "normal") return [];
    const moves = [];
    for (const dir of [-1, 1]) {
      const kingToX = dir === 1 ? width - 2 : 2;
      const rookToX = dir === 1 ? width - 3 : 3;
      let rookId = null;
      let rookFromX = x2;
      for (let scan = x2 + dir; scan >= 0 && scan < width; scan += dir) {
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
      if (!spanIsClear(state, y, x2, kingToX, inst.id, rookId)) continue;
      if (!spanIsClear(state, y, rookFromX, rookToX, inst.id, rookId)) continue;
      const finalTo = { x: kingToX, y };
      moves.push({
        from: { x: x2, y },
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
  function enPassantMove(state, x2, y, inst, piece, seen, forward) {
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
    if (Math.abs(previous.finalTo.x - x2) + Math.abs(previous.finalTo.y - y) !== 1) return null;
    if (state.board[skipped.y]?.[skipped.x] !== null) return null;
    if (seen[skipped.y * state.variant.board.width + skipped.x]) return null;
    const patterns = piece.capture.length > 0 ? piece.capture : piece.move;
    const attacksIt = patterns.some(
      (pattern) => pattern.vectors.some((raw) => {
        const v = orient(piece, forward, raw, inst.orientation ?? 0);
        return x2 + v.x === skipped.x && y + v.y === skipped.y;
      })
    );
    if (!attacksIt) return null;
    return {
      from: { x: x2, y },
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
      for (let x2 = 0; x2 < row.length; x2++) {
        const id = row[x2];
        if (!id) continue;
        const inst = state.pieces[id];
        if (!inst) continue;
        if (inst.team === teamId) {
          if (state.pieceTypes[inst.typeId]?.flags.royal) royalIds.add(id);
          continue;
        }
        enemies.push({ id, at: { x: x2, y } });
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
      for (let x2 = 0; x2 < state.board[y].length; x2++) {
        const id = state.board[y][x2];
        if (!id) continue;
        const inst = state.pieces[id];
        if (!inst || inst.team === teamId) continue;
        if (state.pieceTypes[inst.typeId]?.icon !== "queen") continue;
        for (const m of movesFor(state, x2, y)) {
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
      for (let x2 = 0; x2 < state.board[y].length; x2++) {
        if (state.board[y][x2] === pieceId) return { x: x2, y };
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
      for (let x2 = 0; x2 < row.length; x2++) {
        const id = row[x2];
        if (!id) continue;
        const inst = state.pieces[id];
        if (!inst || inst.team !== teamId) continue;
        if (movesFor(state, x2, y).some((m) => !!m.capturedId)) return true;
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
      for (let x2 = 0; x2 < row.length; x2++) {
        const id = row[x2];
        if (!id) continue;
        const inst = state.pieces[id];
        if (!inst || inst.team !== teamId) continue;
        if (!state.pieceTypes[inst.typeId]?.flags.predator) continue;
        for (const move of movesFor(state, x2, y)) {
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
  function getLegalMoves(state, x2, y) {
    if (x2 === PASS_SQUARE.x && y === PASS_SQUARE.y) {
      const pass = staggerPass(state);
      return pass ? [pass] : [];
    }
    const limbo = displacedPieces(state, controlledTeamId(state.variant, state.turn)).find(
      (p) => p.displaced.x === x2 && p.displaced.y === y
    );
    if (limbo) return legalReemergence(state, limbo).map((option) => option.move);
    return legalOptions(state, x2, y).map((option) => option.move);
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
  function legalOptions(state, x2, y) {
    const pieceId = state.board[y]?.[x2];
    if (!pieceId) return [];
    const inst = state.pieces[pieceId];
    if (!inst) return [];
    const options = [];
    const forced = captureIsForced(state, inst.team);
    const predatorOnly = predatorForcedCaptures(state, inst.team);
    const predatorKeys = predatorOnly ? new Set(predatorOnly.map(predatorKey)) : null;
    for (const move of movesFor(state, x2, y)) {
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
    for (let x2 = move.from.x + step; ; x2 += step) {
      if (!isRoyalSafeOnSquare(state, move.pieceId, inst.team, x2, move.from.y)) return false;
      if (x2 === move.finalTo.x) break;
    }
    return true;
  }
  function fillAttackedSquares(state, enemyTeams, out2) {
    const width = state.variant.board.width;
    for (let y = 0; y < state.board.length; y++) {
      const row = state.board[y];
      for (let x2 = 0; x2 < row.length; x2++) {
        const id = row[x2];
        if (!id) continue;
        const inst = state.pieces[id];
        if (!inst || !enemyTeams.has(inst.team)) continue;
        for (const move of movesFor(state, x2, y)) {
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
      let x2 = royalAt.x + dir.x;
      let y = royalAt.y + dir.y;
      let first = null;
      let firstId = null;
      let blocked = false;
      while (inBounds(state.variant.board, x2, y)) {
        const tile = tileAt(state.variant, x2, y);
        if (isBlocking(tile) || tile?.terrain === "portal" || tile?.terrain === "oneway") {
          blocked = true;
          break;
        }
        const occupant = state.board[y][x2];
        if (occupant) {
          first = { x: x2, y };
          firstId = occupant;
          break;
        }
        x2 += dir.x;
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
        for (let x2 = 0; x2 < width; x2++) {
          if (state.board[y][x2] !== null) continue;
          if (pawn && (y === 0 || y === height - 1)) continue;
          const tile = tileAt(state.variant, x2, y);
          if (tile?.terrain === "void" || tile?.terrain === "wall") continue;
          const move = {
            from: { x: x2, y },
            to: { x: x2, y },
            pieceId: `drop|${totalPly(state)}|${typeId}|${teamId}|${x2},${y}`,
            drop: { typeId },
            effects: [],
            finalTo: { x: x2, y }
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
    return moves.map((move, i2) => ({ move, next: states[i2] }));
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
    let inLimbo = null;
    for (const id in state.pieces) {
      const p = state.pieces[id];
      if (p.displaced && p.team === teamId) (inLimbo ?? (inLimbo = [])).push(p);
    }
    if (inLimbo) {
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
      for (let x2 = 0; x2 < row.length; x2++) {
        const id = row[x2];
        if (!id) continue;
        const inst = state.pieces[id];
        if (!inst || inst.team !== teamId) continue;
        if (state.pieceTypes[inst.typeId]?.flags.royal) royals.push({ id, at: { x: x2, y } });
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
      for (let x2 = 0; x2 < row.length; x2++) {
        const pieceId = row[x2];
        if (!pieceId) continue;
        const inst = state.pieces[pieceId];
        if (!inst || inst.team !== teamId) continue;
        for (const move of movesFor(state, x2, y)) {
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
    for (let i2 = 0; i2 < drops.moves.length; i2++) {
      moves.push(drops.moves[i2]);
      states.push(drops.states[i2]);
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
  function isRoyalSafeOnSquare(state, royalId, teamId, x2, y) {
    const probe = cloneState(state);
    const from = findPiece(probe, royalId);
    if (!from) return false;
    probe.board[from.y][from.x] = null;
    probe.board[y][x2] = royalId;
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
      for (let x2 = 0; x2 < state.board[y].length; x2++) {
        const id = state.board[y][x2];
        if (!id) continue;
        const inst = state.pieces[id];
        if (!inst || inst.team !== teamId) continue;
        if (getLegalMoves(state, x2, y).length > 0) return true;
      }
    }
    return !!staggerPass(state, teamId);
  }
  function respawnSquare(state, predatorId) {
    const free = (x2, y) => inBounds(state.variant.board, x2, y) && !isBlocking(tileAt(state.variant, x2, y)) && state.board[y][x2] === null;
    const origin = predatorId.split("|").pop()?.split(",") ?? [];
    if (origin.length === 2) {
      const x2 = Number(origin[0]);
      const y = Number(origin[1]);
      if (Number.isInteger(x2) && Number.isInteger(y) && free(x2, y)) return { x: x2, y };
    }
    const empties = [];
    for (let y = 0; y < state.variant.board.height; y++) {
      for (let x2 = 0; x2 < state.variant.board.width; x2++) {
        if (free(x2, y)) empties.push({ x: x2, y });
      }
    }
    if (!empties.length) return null;
    let seed = (state.randomSeed ?? state.variant.randomSeed ?? 1) >>> 0;
    seed = nextSeed(seed);
    state.randomSeed = seed;
    return empties[seed % empties.length];
  }
  function applyMove(state, move, options = {}) {
    var _a2;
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
          (_a2 = next.pieces[move.pieceId]).promotedFrom ?? (_a2.promotedFrom = piece.id);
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
        for (let x2 = 0; x2 < row.length; x2++) {
          const id = row[x2];
          if (!id) continue;
          const queenInst = next.pieces[id];
          if (!queenInst) continue;
          if (next.pieceTypes[queenInst.typeId]?.icon !== "queen") continue;
          for (const eye of movesFor(next, x2, y)) {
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
      for (let x2 = 0; x2 < state.board[y].length; x2++) {
        if (x2 === move.from.x && y === move.from.y) continue;
        const id = state.board[y][x2];
        if (!id) continue;
        const other = state.pieces[id];
        if (other.team !== inst.team) continue;
        if (state.pieceTypes[other.typeId]?.icon !== icon) continue;
        const reaches = movesFor(state, x2, y).some(
          (m) => m.finalTo.x === move.finalTo.x && m.finalTo.y === move.finalTo.y
        );
        if (reaches) rivals.push({ x: x2, y });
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
    return ys.flatMap((y) => xs.map((x2) => ({ x: x2, y })));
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
  function put(setup, typeId, team, x2, y) {
    setup.push({ typeId, team, x: x2, y });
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
      back.forEach((n, x2) => put(setup, byName(n[0].toUpperCase() + n.slice(1)), team, x2, rank));
      for (let x2 = 0; x2 < 8; x2++) put(setup, pawn.id, team, x2, pawnRank);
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
      row.forEach((n, x2) => put(setup, byName(n), team, x2, rank));
      for (let x2 = 0; x2 < 6; x2++) put(setup, pawn.id, team, x2, pawnRank);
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
      back.forEach((piece, x2) => put(setup, piece.id, team, x2, rank));
      for (let x2 = 0; x2 < 8; x2++) put(setup, horse.id, team, x2, pawnRank);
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
      back.forEach((piece, x2) => put(setup, piece.id, team, x2, rank));
      for (let x2 = 0; x2 < 8; x2++) put(setup, pawn.id, team, x2, pawnRank);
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
      for (let x2 = 0; x2 < 8; x2 += 2) put(setup, gem.id, team, x2, pawnRank);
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
      back.forEach((piece, x2) => put(setup, piece.id, team, x2, rank));
      for (let x2 = 0; x2 < 8; x2++) put(setup, pawn.id, team, x2, pawnRank);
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
    for (let i2 = out2.length - 1; i2 > 0; i2--) {
      const j = Math.floor(Math.random() * (i2 + 1));
      [out2[i2], out2[j]] = [out2[j], out2[i2]];
    }
    return out2;
  }
  function randomBackRank() {
    const rank = Array(8).fill(null);
    const free = () => [0, 1, 2, 3, 4, 5, 6, 7].filter((x2) => rank[x2] === null);
    const pick = (list) => list[Math.floor(Math.random() * list.length)];
    rank[pick([0, 2, 4, 6])] = "B";
    rank[pick([1, 3, 5, 7])] = "B";
    const afterBishops = free();
    rank[pick(afterBishops)] = "Q";
    const knights = shuffle(free()).slice(0, 2);
    for (const x2 of knights) rank[x2] = "N";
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
      wanted.forEach((typeId, x2) => {
        if (typeId) setup.push({ typeId, team: team.id, x: x2, y });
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
      for (let x2 = 0; x2 < 8; x2++) setup.push({ typeId: pawn.id, team: "white", x: x2, y });
    }
    for (const x2 of [1, 2, 5, 6]) setup.push({ typeId: pawn.id, team: "white", x: x2, y: 3 });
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
      row.split("").forEach((ch, x2) => {
        const typeId = ids.get(byLetter[ch]);
        if (!typeId) return;
        const team = ch === ch.toLowerCase() ? "black" : "white";
        setup.push({ typeId, team, x: x2, y });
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
  function squareKey(x2, y) {
    return `${x2},${y}`;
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
      for (let x2 = 0; x2 < row.length; x2++) {
        const id = row[x2];
        if (!id) continue;
        const inst = state.pieces[id];
        const piece = state.pieceTypes[inst.typeId];
        if (!piece) continue;
        const mine = inst.team === teamId;
        const key = squareKey(x2, y);
        const attackers = mine ? enemyScan.attacks.get(key) ?? 0 : myScan.attacks.get(key) ?? 0;
        if (attackers === 0) continue;
        const defenders = mine ? defenderCount(state, teamId, id, { x: x2, y }, opponents[0].id) : defenderCount(state, inst.team, id, { x: x2, y }, teamId);
        const sign = mine ? -1 : 1;
        score += sign * piece.value * (defenders === 0 ? 45 : 12);
      }
    }
    return score;
  }
  function nearestEnemy(state, x2, y, team) {
    let nearest = 99;
    for (let ry = 0; ry < state.board.length; ry++) {
      const row = state.board[ry];
      for (let rx = 0; rx < row.length; rx++) {
        const id = row[rx];
        if (!id) continue;
        const inst = state.pieces[id];
        if (inst.team === team) continue;
        const distance = Math.max(Math.abs(rx - x2), Math.abs(ry - y));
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
      for (let x2 = 0; x2 < row.length; x2++) {
        const id = row[x2];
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
              ...hill.map((c) => Math.max(Math.abs(c.x - x2), Math.abs(c.y - y)))
            );
            score += sign * Math.max(0, 1 - nearest / hillScale) * 90;
          }
          if (raceWins) {
            const progress2 = forward[inst.team] === "down" ? y / span : (span - y) / span;
            score += sign * progress2 * 300;
          }
          royalX[royalCount] = x2;
          royalY[royalCount] = y;
          royalTeam[royalCount] = inst.team;
          royalCount += 1;
          continue;
        }
        const progress = forward[inst.team] === "down" ? y / span : (span - y) / span;
        score += sign * progress * progress * Math.min(piece.value, 3) * 30;
        const dist = Math.hypot(x2 - centerX, y - centerY) / maxDist;
        score += sign * (1 - dist) * Math.min(piece.value, 3) * 12;
        if (inst.hasMoved) score += sign * 10;
      }
    }
    for (const id in state.pieces) {
      const inst = state.pieces[id];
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
    for (let i2 = 0; i2 < royalCount; i2++) {
      const nearest = Math.min(4, nearestEnemy(state, royalX[i2], royalY[i2], royalTeam[i2]));
      const sign = royalTeam[i2] === teamId ? -1 : 1;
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
    for (let i2 = 0; i2 < name.length; i2++) {
      h = Math.imul(h ^ name.charCodeAt(i2), 16777619);
    }
    return h ^ h >>> 15;
  }
  function indicesFor(variant) {
    const cached = indexCache.get(variant);
    if (cached) return cached;
    const types = /* @__PURE__ */ new Map();
    variant.pieceTypes.forEach((piece, i2) => types.set(piece.id, i2));
    const teams = /* @__PURE__ */ new Map();
    variant.teams.forEach((team, i2) => teams.set(team.id, i2));
    let seed = 2166136261;
    const text = JSON.stringify(variant);
    for (let i2 = 0; i2 < text.length; i2++) {
      seed = Math.imul(seed ^ text.charCodeAt(i2), 16777619);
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
      for (let x2 = 0; x2 < row.length; x2++) {
        const id = row[x2];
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
    for (const id in state.pieces) {
      const inst = state.pieces[id];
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
      (piece) => Array.from({ length: DICE_SIDES }, (_, i2) => i2 + 1).map((value) => ({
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
    for (let i2 = 0; i2 < moves.length; i2++) {
      const move = moves[i2];
      const { from, to } = squaresOf(move, width);
      let score = moveWeight(move, state);
      if (ctx.ttMove && ctx.ttMove.from === from && ctx.ttMove.to === to) {
        weights[i2] = 1e7;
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
      weights[i2] = score;
    }
    const order = moves.map((_, i2) => i2);
    order.sort((a, b) => weights[b] - weights[a]);
    return order.map((i2) => moves[i2]);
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
    for (let i2 = 0; i2 < ordered.length; i2++) {
      const move = ordered[i2];
      const next = applyMove(state, move, { compute: false, search: true });
      let score;
      if (reachedPointTarget(state, next, ctx)) {
        score = MATE - ply;
      } else if (i2 === 0) {
        score = -negamax(next, depth - 1, -beta, -alpha, ply + 1, ctx);
      } else {
        const quiet = !move.capturedId && !move.promotionTypeId;
        const reduced = quiet && i2 >= 3 && depth >= 3 ? 1 : 0;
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
    for (let i2 = 0; i2 < ordered.length; i2++) {
      const move = ordered[i2];
      if (ctx.exclude?.has(moveKey(move))) continue;
      const next = applyMove(state, move, { compute: false, search: true });
      let score;
      if (reachedPointTarget(state, next, ctx)) {
        score = MATE - 1;
      } else if (i2 === 0) {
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

  // node_modules/@bufbuild/protobuf/dist/esm/is-message.js
  function isMessage(arg, schema) {
    const isMessage2 = arg !== null && typeof arg == "object" && "$typeName" in arg && typeof arg.$typeName == "string";
    if (!isMessage2) {
      return false;
    }
    if (schema === void 0) {
      return true;
    }
    return schema.typeName === arg.$typeName;
  }

  // node_modules/@bufbuild/protobuf/dist/esm/descriptors.js
  var ScalarType;
  (function(ScalarType2) {
    ScalarType2[ScalarType2["DOUBLE"] = 1] = "DOUBLE";
    ScalarType2[ScalarType2["FLOAT"] = 2] = "FLOAT";
    ScalarType2[ScalarType2["INT64"] = 3] = "INT64";
    ScalarType2[ScalarType2["UINT64"] = 4] = "UINT64";
    ScalarType2[ScalarType2["INT32"] = 5] = "INT32";
    ScalarType2[ScalarType2["FIXED64"] = 6] = "FIXED64";
    ScalarType2[ScalarType2["FIXED32"] = 7] = "FIXED32";
    ScalarType2[ScalarType2["BOOL"] = 8] = "BOOL";
    ScalarType2[ScalarType2["STRING"] = 9] = "STRING";
    ScalarType2[ScalarType2["BYTES"] = 12] = "BYTES";
    ScalarType2[ScalarType2["UINT32"] = 13] = "UINT32";
    ScalarType2[ScalarType2["SFIXED32"] = 15] = "SFIXED32";
    ScalarType2[ScalarType2["SFIXED64"] = 16] = "SFIXED64";
    ScalarType2[ScalarType2["SINT32"] = 17] = "SINT32";
    ScalarType2[ScalarType2["SINT64"] = 18] = "SINT64";
  })(ScalarType || (ScalarType = {}));

  // node_modules/@bufbuild/protobuf/dist/esm/wire/varint.js
  function varint64read() {
    const buf = this.buf;
    let pos = this.pos;
    let lo = 0;
    let hi = 0;
    for (let shift = 0; shift < 28; shift += 7) {
      const b = buf[pos++];
      lo |= (b & 127) << shift;
      if ((b & 128) == 0) {
        this.pos = pos;
        this.assertBounds();
        this.varint64Lo = lo;
        this.varint64Hi = hi;
        return;
      }
    }
    const middleByte = buf[pos++];
    lo |= (middleByte & 15) << 28;
    hi = (middleByte & 112) >> 4;
    if ((middleByte & 128) == 0) {
      this.pos = pos;
      this.assertBounds();
      this.varint64Lo = lo;
      this.varint64Hi = hi;
      return;
    }
    for (let shift = 3; shift <= 31; shift += 7) {
      const b = buf[pos++];
      hi |= (b & 127) << shift;
      if ((b & 128) == 0) {
        this.pos = pos;
        this.assertBounds();
        this.varint64Lo = lo;
        this.varint64Hi = hi;
        return;
      }
    }
    throw new Error("invalid varint");
  }
  var TWO_PWR_32_DBL = 4294967296;
  function int64FromString(dec) {
    const minus = dec[0] === "-";
    if (minus) {
      dec = dec.slice(1);
    }
    const base = 1e6;
    let lowBits = 0;
    let highBits = 0;
    function add1e6digit(begin, end) {
      const digit1e6 = Number(dec.slice(begin, end));
      highBits *= base;
      lowBits = lowBits * base + digit1e6;
      if (lowBits >= TWO_PWR_32_DBL) {
        highBits = highBits + (lowBits / TWO_PWR_32_DBL | 0);
        lowBits = lowBits % TWO_PWR_32_DBL;
      }
    }
    add1e6digit(-24, -18);
    add1e6digit(-18, -12);
    add1e6digit(-12, -6);
    add1e6digit(-6);
    return minus ? negate(lowBits, highBits) : newBits(lowBits, highBits);
  }
  function int64ToString(lo, hi) {
    let bits = newBits(lo, hi);
    const negative = bits.hi & 2147483648;
    if (negative) {
      bits = negate(bits.lo, bits.hi);
    }
    const result = uInt64ToString(bits.lo, bits.hi);
    return negative ? "-" + result : result;
  }
  function uInt64ToString(lo, hi) {
    ({ lo, hi } = toUnsigned(lo, hi));
    if (hi <= 2097151) {
      return String(TWO_PWR_32_DBL * hi + lo);
    }
    const low = lo & 16777215;
    const mid = (lo >>> 24 | hi << 8) & 16777215;
    const high = hi >> 16 & 65535;
    let digitA = low + mid * 6777216 + high * 6710656;
    let digitB = mid + high * 8147497;
    let digitC = high * 2;
    const base = 1e7;
    if (digitA >= base) {
      digitB += Math.floor(digitA / base);
      digitA %= base;
    }
    if (digitB >= base) {
      digitC += Math.floor(digitB / base);
      digitB %= base;
    }
    return digitC.toString() + decimalFrom1e7WithLeadingZeros(digitB) + decimalFrom1e7WithLeadingZeros(digitA);
  }
  function toUnsigned(lo, hi) {
    return { lo: lo >>> 0, hi: hi >>> 0 };
  }
  function newBits(lo, hi) {
    return { lo: lo | 0, hi: hi | 0 };
  }
  function negate(lowBits, highBits) {
    highBits = ~highBits;
    if (lowBits) {
      lowBits = ~lowBits + 1;
    } else {
      highBits += 1;
    }
    return newBits(lowBits, highBits);
  }
  var decimalFrom1e7WithLeadingZeros = (digit1e7) => {
    const partial = String(digit1e7);
    return "0000000".slice(partial.length) + partial;
  };
  function varint32write(value, bytes) {
    if (value >>> 0 < 128) {
      bytes.push(value);
      return;
    }
    if (value >= 0) {
      while (value > 127) {
        bytes.push(value & 127 | 128);
        value = value >>> 7;
      }
      bytes.push(value);
    } else {
      for (let i2 = 0; i2 < 9; i2++) {
        bytes.push(value & 127 | 128);
        value = value >> 7;
      }
      bytes.push(1);
    }
  }
  function varint32read() {
    let b = this.buf[this.pos++];
    if ((b & 128) === 0) {
      this.assertBounds();
      return b;
    }
    let result = b & 127;
    b = this.buf[this.pos++];
    result |= (b & 127) << 7;
    if ((b & 128) === 0) {
      this.assertBounds();
      return result;
    }
    b = this.buf[this.pos++];
    result |= (b & 127) << 14;
    if ((b & 128) === 0) {
      this.assertBounds();
      return result;
    }
    b = this.buf[this.pos++];
    result |= (b & 127) << 21;
    if ((b & 128) === 0) {
      this.assertBounds();
      return result;
    }
    b = this.buf[this.pos++];
    result |= (b & 15) << 28;
    for (let readBytes = 5; (b & 128) !== 0 && readBytes < 10; readBytes++)
      b = this.buf[this.pos++];
    if ((b & 128) !== 0)
      throw new Error("invalid varint");
    this.assertBounds();
    return result >>> 0;
  }

  // node_modules/@bufbuild/protobuf/dist/esm/proto-int64.js
  var protoInt64 = /* @__PURE__ */ makeInt64Support();
  function makeInt64Support() {
    const dv = new DataView(new ArrayBuffer(8));
    const ok = typeof BigInt === "function" && typeof dv.getBigInt64 === "function" && typeof dv.getBigUint64 === "function" && typeof dv.setBigInt64 === "function" && typeof dv.setBigUint64 === "function" && (!!globalThis.Deno || !!globalThis.Bun || typeof process != "object" || typeof process.env != "object" || process.env.BUF_BIGINT_DISABLE !== "1");
    if (ok) {
      const MIN = BigInt("-9223372036854775808");
      const MAX = BigInt("9223372036854775807");
      const UMIN = BigInt("0");
      const UMAX = BigInt("18446744073709551615");
      return {
        zero: BigInt(0),
        supported: true,
        parse(value) {
          const bi = typeof value == "bigint" ? value : BigInt(value);
          if (bi > MAX || bi < MIN) {
            throw new Error(`invalid int64: ${value}`);
          }
          return bi;
        },
        uParse(value) {
          const bi = typeof value == "bigint" ? value : BigInt(value);
          if (bi > UMAX || bi < UMIN) {
            throw new Error(`invalid uint64: ${value}`);
          }
          return bi;
        },
        enc(value) {
          dv.setBigInt64(0, this.parse(value), true);
          return {
            lo: dv.getInt32(0, true),
            hi: dv.getInt32(4, true)
          };
        },
        uEnc(value) {
          dv.setBigInt64(0, this.uParse(value), true);
          return {
            lo: dv.getInt32(0, true),
            hi: dv.getInt32(4, true)
          };
        },
        dec(lo, hi) {
          dv.setInt32(0, lo, true);
          dv.setInt32(4, hi, true);
          return dv.getBigInt64(0, true);
        },
        uDec(lo, hi) {
          dv.setInt32(0, lo, true);
          dv.setInt32(4, hi, true);
          return dv.getBigUint64(0, true);
        }
      };
    }
    return {
      zero: "0",
      supported: false,
      parse(value) {
        if (typeof value != "string") {
          value = value.toString();
        }
        assertInt64String(value);
        return value;
      },
      uParse(value) {
        if (typeof value != "string") {
          value = value.toString();
        }
        assertUInt64String(value);
        return value;
      },
      enc(value) {
        if (typeof value != "string") {
          value = value.toString();
        }
        assertInt64String(value);
        return int64FromString(value);
      },
      uEnc(value) {
        if (typeof value != "string") {
          value = value.toString();
        }
        assertUInt64String(value);
        return int64FromString(value);
      },
      dec(lo, hi) {
        return int64ToString(lo, hi);
      },
      uDec(lo, hi) {
        return uInt64ToString(lo, hi);
      }
    };
  }
  function assertInt64String(value) {
    if (!/^-?[0-9]+$/.test(value)) {
      throw new Error("invalid int64: " + value);
    }
  }
  function assertUInt64String(value) {
    if (!/^[0-9]+$/.test(value)) {
      throw new Error("invalid uint64: " + value);
    }
  }

  // node_modules/@bufbuild/protobuf/dist/esm/reflect/scalar.js
  function scalarZeroValue(type, longAsString) {
    switch (type) {
      case ScalarType.STRING:
        return "";
      case ScalarType.BOOL:
        return false;
      case ScalarType.DOUBLE:
      case ScalarType.FLOAT:
        return 0;
      case ScalarType.INT64:
      case ScalarType.UINT64:
      case ScalarType.SFIXED64:
      case ScalarType.FIXED64:
      case ScalarType.SINT64:
        return longAsString ? "0" : protoInt64.zero;
      case ScalarType.BYTES:
        return new Uint8Array(0);
      default:
        return 0;
    }
  }

  // node_modules/@bufbuild/protobuf/dist/esm/reflect/unsafe.js
  function unsafeIsSetExplicit(target, localName) {
    return Object.prototype.hasOwnProperty.call(target, localName) && target[localName] !== void 0;
  }
  function setOwn(obj, key, value) {
    if (key === "__proto__") {
      Object.defineProperty(obj, "__proto__", {
        value,
        writable: true,
        enumerable: true,
        configurable: true
      });
    } else {
      obj[key] = value;
    }
  }

  // node_modules/@bufbuild/protobuf/dist/esm/reflect/guard.js
  function isObject(arg) {
    return arg !== null && typeof arg == "object" && !Array.isArray(arg);
  }

  // node_modules/@bufbuild/protobuf/dist/esm/wkt/wrappers.js
  function isWrapperDesc(messageDesc2) {
    const f = messageDesc2.fields[0];
    return isWrapperTypeName(messageDesc2.typeName) && f !== void 0 && f.fieldKind == "scalar" && f.name == "value" && f.number == 1;
  }
  var wrapperTypeNames = /* @__PURE__ */ new Set([
    "google.protobuf.DoubleValue",
    "google.protobuf.FloatValue",
    "google.protobuf.Int64Value",
    "google.protobuf.UInt64Value",
    "google.protobuf.Int32Value",
    "google.protobuf.UInt32Value",
    "google.protobuf.BoolValue",
    "google.protobuf.StringValue",
    "google.protobuf.BytesValue"
  ]);
  function isWrapperTypeName(name) {
    return wrapperTypeNames.has(name);
  }

  // node_modules/@bufbuild/protobuf/dist/esm/create.js
  var EDITION_PROTO3 = 999;
  var EDITION_PROTO2 = 998;
  var IMPLICIT = 2;
  function create(schema, init) {
    if (isMessage(init, schema)) {
      return init;
    }
    return compiledCreate(schema)(init);
  }
  var compiledCreates = /* @__PURE__ */ new WeakMap();
  function compiledCreate(desc) {
    let compiled = compiledCreates.get(desc);
    if (compiled === void 0) {
      compiled = compileCreate(desc);
      compiledCreates.set(desc, compiled);
    }
    return compiled;
  }
  var INIT_SINGULAR = 0;
  var INIT_LIST = 1;
  var INIT_MAP = 2;
  var INIT_ONEOF = 3;
  function compileCreate(desc) {
    const typeName = desc.typeName;
    const { properties, prototype } = compileInitMessage(desc);
    return (init) => {
      let message;
      if (prototype !== void 0) {
        message = Object.create(prototype);
        message.$typeName = typeName;
      } else {
        message = { $typeName: typeName };
      }
      for (let i2 = 0; i2 < properties.length; i2++) {
        const property = properties[i2];
        const name = property.name;
        const initValue = init === null || init === void 0 ? void 0 : init[name];
        switch (property.kind) {
          case INIT_SINGULAR:
            if (initValue != null) {
              message[name] = property.convert !== void 0 ? property.convert(initValue) : initValue;
            } else if (property.constant !== void 0) {
              message[name] = property.constant;
            }
            break;
          case INIT_LIST:
            message[name] = property.convert !== void 0 && Array.isArray(initValue) ? initValue.map(property.convert) : initValue !== null && initValue !== void 0 ? initValue : [];
            break;
          case INIT_MAP:
            if (property.convert === void 0 || !isObject(initValue)) {
              message[name] = initValue !== null && initValue !== void 0 ? initValue : {};
            } else {
              const converted = {};
              const keys = Object.keys(initValue);
              for (let k = 0; k < keys.length; k++) {
                setOwn(converted, keys[k], property.convert(initValue[keys[k]]));
              }
              message[name] = converted;
            }
            break;
          case INIT_ONEOF: {
            const oneofValue = initValue;
            if ((oneofValue === null || oneofValue === void 0 ? void 0 : oneofValue.case) != null) {
              const convert = property.convert.get(oneofValue.case);
              if (convert !== void 0) {
                message[name] = {
                  case: oneofValue.case,
                  value: convert(oneofValue.value)
                };
                break;
              }
            }
            message[name] = { case: void 0 };
            break;
          }
        }
      }
      return message;
    };
  }
  function compileInitMessage(desc) {
    var _a2, _b2;
    const properties = [];
    const prototype = {};
    const usePrototype = needsPrototypeChain(desc);
    for (const member of desc.members) {
      const name = member.localName;
      if (member.kind == "oneof") {
        properties.push({
          name,
          kind: INIT_ONEOF,
          constant: void 0,
          convert: compileConvertOneof(member)
        });
        continue;
      }
      switch (member.fieldKind) {
        case "message": {
          properties.push({
            name,
            kind: INIT_SINGULAR,
            constant: void 0,
            convert: compileConvertMessage(member)
          });
          break;
        }
        case "list": {
          properties.push({
            name,
            kind: INIT_LIST,
            constant: void 0,
            convert: member.listKind == "message" ? (_a2 = compileConvertMessage(member)) !== null && _a2 !== void 0 ? _a2 : ((value) => value) : member.scalar == ScalarType.BYTES ? toU8Arr : void 0
          });
          break;
        }
        case "map": {
          properties.push({
            name,
            kind: INIT_MAP,
            constant: void 0,
            convert: member.mapKind == "message" ? (_b2 = compileConvertMessage(member)) !== null && _b2 !== void 0 ? _b2 : ((value) => value) : member.scalar == ScalarType.BYTES ? toU8Arr : void 0
          });
          break;
        }
        default: {
          const zeroValue = createZeroValue(member);
          properties.push({
            name,
            kind: INIT_SINGULAR,
            constant: member.presence == IMPLICIT ? zeroValue : void 0,
            convert: member.fieldKind == "scalar" && member.scalar == ScalarType.BYTES ? toU8Arr : void 0
          });
          if (usePrototype) {
            prototype[name] = zeroValue;
          }
          break;
        }
      }
    }
    return {
      properties,
      prototype: usePrototype ? prototype : void 0
    };
  }
  function compileConvertOneof(oneof) {
    const converters = /* @__PURE__ */ new Map();
    for (const field of oneof.fields) {
      let convert;
      if (field.fieldKind == "message") {
        convert = compileConvertMessage(field);
      } else if (field.fieldKind == "scalar" && field.scalar == ScalarType.BYTES) {
        convert = toU8Arr;
      }
      converters.set(field.localName, convert !== null && convert !== void 0 ? convert : ((value) => value));
    }
    return converters;
  }
  function compileConvertMessage(field) {
    if (field.fieldKind == "message" && !field.oneof && isWrapperDesc(field.message)) {
      return field.message.fields[0].scalar == ScalarType.BYTES ? toU8Arr : void 0;
    }
    if (field.message.typeName == "google.protobuf.Struct" && field.parent.typeName !== "google.protobuf.Value") {
      return void 0;
    }
    const messageDesc2 = field.message;
    let compiled;
    return (value) => {
      if (!isObject(value) || isMessage(value, messageDesc2)) {
        return value;
      }
      compiled !== null && compiled !== void 0 ? compiled : compiled = compiledCreate(messageDesc2);
      return compiled(value);
    };
  }
  function toU8Arr(value) {
    return Array.isArray(value) ? new Uint8Array(value) : value;
  }
  function needsPrototypeChain(desc) {
    switch (desc.file.edition) {
      case EDITION_PROTO3:
        return false;
      case EDITION_PROTO2:
        return true;
      default:
        return desc.fields.some((f) => f.presence != IMPLICIT && f.fieldKind != "message" && !f.oneof);
    }
  }
  function createZeroValue(field) {
    const defaultValue = field.getDefaultValue();
    if (defaultValue !== void 0) {
      return field.fieldKind == "scalar" && field.longAsString ? defaultValue.toString() : defaultValue;
    }
    return field.fieldKind == "scalar" ? scalarZeroValue(field.scalar, field.longAsString) : field.enum.values[0].number;
  }

  // node_modules/@bufbuild/protobuf/dist/esm/reflect/error.js
  var FieldError = class extends Error {
    constructor(fieldOrOneof, message, name = "FieldValueInvalidError") {
      super(message);
      this.name = name;
      this.field = () => fieldOrOneof;
    }
  };

  // node_modules/@bufbuild/protobuf/dist/esm/wire/text-encoding.js
  var te;
  function configureTextEncoding(textEncoding) {
    var _a2;
    te = Object.assign(Object.assign({}, textEncoding), { encodeUtf8Into: (_a2 = textEncoding.encodeUtf8Into) !== null && _a2 !== void 0 ? _a2 : emulateEncodeInto(textEncoding.encodeUtf8.bind(textEncoding)) });
  }
  function getTextEncoding() {
    if (!te) {
      const globals = globalThis;
      if (!globals.TextEncoder || !globals.TextDecoder) {
        throw new Error("encoding API missing: install TextEncoder and TextDecoder on globalThis");
      }
      const textEncoder = new globals.TextEncoder();
      const textDecoder = new globals.TextDecoder("utf-8", {
        ignoreBOM: true
      });
      let textDecoderStrict;
      const config = {
        encodeUtf8(text) {
          return textEncoder.encode(text);
        },
        decodeUtf8(bytes, strict) {
          if (strict) {
            if (!textDecoderStrict) {
              textDecoderStrict = new globals.TextDecoder("utf-8", {
                fatal: true,
                ignoreBOM: true
              });
            }
            return textDecoderStrict.decode(bytes);
          }
          return textDecoder.decode(bytes);
        },
        checkUtf8(text) {
          try {
            encodeURIComponent(text);
            return true;
          } catch (_) {
            return false;
          }
        }
      };
      if (textEncoder.encodeInto) {
        config.encodeUtf8Into = textEncoder.encodeInto.bind(textEncoder);
      }
      const nativeStringIsWellFormed = String.prototype.isWellFormed;
      if (nativeStringIsWellFormed) {
        config.checkUtf8 = (text) => {
          return nativeStringIsWellFormed.call(text);
        };
      }
      configureTextEncoding(config);
    }
    return te;
  }
  function emulateEncodeInto(encodeUtf8) {
    return (text, dest) => {
      const bytes = encodeUtf8(text);
      dest.set(bytes);
      return { written: bytes.byteLength };
    };
  }

  // node_modules/@bufbuild/protobuf/dist/esm/wire/binary-encoding.js
  var WireType;
  (function(WireType2) {
    WireType2[WireType2["Varint"] = 0] = "Varint";
    WireType2[WireType2["Bit64"] = 1] = "Bit64";
    WireType2[WireType2["LengthDelimited"] = 2] = "LengthDelimited";
    WireType2[WireType2["StartGroup"] = 3] = "StartGroup";
    WireType2[WireType2["EndGroup"] = 4] = "EndGroup";
    WireType2[WireType2["Bit32"] = 5] = "Bit32";
  })(WireType || (WireType = {}));
  var UINT32_MAX = 4294967295;
  var INT32_MAX = 2147483647;
  var INT32_MIN = -2147483648;
  var BinaryWriter = class {
    constructor(encodeUtf8) {
      this.stackPos = [];
      this.encodeUtf8Into = encodeUtf8 ? emulateEncodeInto(encodeUtf8) : getTextEncoding().encodeUtf8Into;
      this.buffer = EMPTY_BUFFER;
      this.viewCache = EMPTY_VIEW;
      this.pos = 0;
    }
    ensureCapacity(size) {
      const required = this.pos + size;
      if (required > this.buffer.length) {
        let newLen = this.buffer.length || INITIAL_SIZE;
        while (newLen < required)
          newLen *= 2;
        const newBuf = new Uint8Array(newLen);
        if (this.pos > 0)
          newBuf.set(this.buffer);
        this.buffer = newBuf;
      }
    }
    /**
     * The DataView over `buffer`, rebuilt only if the buffer has grown since it
     * was last used.
     */
    view() {
      const bytes = this.buffer;
      const view = this.viewCache;
      if (view.byteLength === bytes.byteLength)
        return view;
      const newView = new DataView(bytes.buffer);
      this.viewCache = newView;
      return newView;
    }
    /**
     * Return all bytes written and reset this writer.
     */
    finish() {
      const result = this.buffer.slice(0, this.pos);
      this.pos = 0;
      this.stackPos = [];
      return result;
    }
    /**
     * Start a new fork for length-delimited data like a message
     * or a packed repeated field.
     *
     * Must be joined later with `join()`.
     */
    fork() {
      this.stackPos.push(this.pos);
      this.ensureCapacity(DEFAULT_LEN_PREFIX_SIZE);
      this.buffer[this.pos++] = 0;
      return this;
    }
    /**
     * Join the last fork. Write its length and bytes, then
     * return to the previous state.
     */
    join() {
      const forkPos = this.stackPos.pop();
      if (forkPos === void 0)
        throw new Error("invalid state, fork stack empty");
      const len = this.pos - forkPos - DEFAULT_LEN_PREFIX_SIZE;
      const lenPrefixSize = varint32Size(len);
      if (lenPrefixSize > DEFAULT_LEN_PREFIX_SIZE) {
        this.ensureCapacity(lenPrefixSize - DEFAULT_LEN_PREFIX_SIZE);
        this.buffer.copyWithin(forkPos + lenPrefixSize, forkPos + DEFAULT_LEN_PREFIX_SIZE, this.pos);
      }
      this.pos = forkPos;
      this.uint32(len);
      this.pos += len;
      return this;
    }
    /**
     * Writes a tag (field number and wire type).
     *
     * Equivalent to `uint32( (fieldNo << 3 | type) >>> 0 )`.
     *
     * Generated code should compute the tag ahead of time and call `uint32()`.
     */
    tag(fieldNo, type) {
      return this.uint32((fieldNo << 3 | type) >>> 0);
    }
    /**
     * Write a chunk of raw bytes.
     */
    raw(chunk) {
      this.ensureCapacity(chunk.length);
      this.buffer.set(chunk, this.pos);
      this.pos += chunk.length;
      return this;
    }
    /**
     * Write a `uint32` value, an unsigned 32 bit varint.
     */
    uint32(value) {
      assertUInt32(value);
      this.ensureCapacity(5);
      if (value < 128) {
        this.buffer[this.pos++] = value;
        return this;
      }
      while (value > 127) {
        this.buffer[this.pos++] = value & 127 | 128;
        value >>>= 7;
      }
      this.buffer[this.pos++] = value;
      return this;
    }
    /**
     * Write a `int32` value, a signed 32 bit varint.
     */
    int32(value) {
      assertInt32(value);
      if (value >= 0) {
        return this.uint32(value);
      }
      this.ensureCapacity(10);
      for (let i2 = 0; i2 < 9; i2++) {
        this.buffer[this.pos++] = value & 127 | 128;
        value >>= 7;
      }
      this.buffer[this.pos++] = 1;
      return this;
    }
    /**
     * Write a `bool` value, a varint.
     */
    bool(value) {
      this.ensureCapacity(1);
      this.buffer[this.pos++] = value ? 1 : 0;
      return this;
    }
    /**
     * Write a `bytes` value, length-delimited arbitrary data.
     */
    bytes(value) {
      this.uint32(value.byteLength);
      return this.raw(value);
    }
    /**
     * Write a `string` value, length-delimited data converted to UTF-8 text.
     */
    string(value) {
      if (typeof value !== "string") {
        value = String(value);
      }
      const len = value.length;
      if (len <= ASCII_MAX_LENGTH) {
        this.ensureCapacity(len + 1);
        const ascii = this.buffer;
        let pos = this.pos;
        ascii[pos++] = len;
        let i2 = 0;
        for (; i2 < len; i2++) {
          const code = value.charCodeAt(i2);
          if (code > 127)
            break;
          ascii[pos++] = code;
        }
        if (i2 == len) {
          this.pos = pos;
          return this;
        }
      }
      this.ensureCapacity(len * 3 + 5);
      const lenPrefixSizeGuess = varint32Size(len);
      const buf = this.buffer;
      const start = this.pos;
      const { written } = this.encodeUtf8Into(value, buf.subarray(start + lenPrefixSizeGuess));
      const lenPrefixSize = varint32Size(written);
      if (lenPrefixSize != lenPrefixSizeGuess) {
        buf.copyWithin(start + lenPrefixSize, start + lenPrefixSizeGuess, start + lenPrefixSizeGuess + written);
      }
      this.uint32(written);
      this.pos += written;
      return this;
    }
    /**
     * Write a `float` value, 32-bit floating point number.
     */
    float(value) {
      assertFloat32(value);
      this.ensureCapacity(4);
      this.view().setFloat32(this.pos, value, true);
      this.pos += 4;
      return this;
    }
    /**
     * Write a `double` value, a 64-bit floating point number.
     */
    double(value) {
      this.ensureCapacity(8);
      this.view().setFloat64(this.pos, value, true);
      this.pos += 8;
      return this;
    }
    /**
     * Write a `fixed32` value, an unsigned, fixed-length 32-bit integer.
     */
    fixed32(value) {
      assertUInt32(value);
      this.ensureCapacity(4);
      this.view().setUint32(this.pos, value, true);
      this.pos += 4;
      return this;
    }
    /**
     * Write a `sfixed32` value, a signed, fixed-length 32-bit integer.
     */
    sfixed32(value) {
      assertInt32(value);
      this.ensureCapacity(4);
      this.view().setInt32(this.pos, value, true);
      this.pos += 4;
      return this;
    }
    /**
     * Write a `sint32` value, a signed, zigzag-encoded 32-bit varint.
     */
    sint32(value) {
      assertInt32(value);
      return this.uint32((value << 1 ^ value >> 31) >>> 0);
    }
    /**
     * Write a `sfixed64` value, a signed, fixed-length 64-bit integer.
     */
    sfixed64(value) {
      const tc = protoInt64.enc(value);
      this.ensureCapacity(8);
      const view = this.view();
      view.setInt32(this.pos, tc.lo, true);
      view.setInt32(this.pos + 4, tc.hi, true);
      this.pos += 8;
      return this;
    }
    /**
     * Write a `fixed64` value, an unsigned, fixed-length 64 bit integer.
     */
    fixed64(value) {
      const tc = protoInt64.uEnc(value);
      this.ensureCapacity(8);
      const view = this.view();
      view.setInt32(this.pos, tc.lo, true);
      view.setInt32(this.pos + 4, tc.hi, true);
      this.pos += 8;
      return this;
    }
    /**
     * Write a `int64` value, a signed 64-bit varint.
     */
    int64(value) {
      const tc = protoInt64.enc(value);
      return this.writeVarint64(tc.lo, tc.hi);
    }
    /**
     * Write a `sint64` value, a signed, zig-zag-encoded 64-bit varint.
     */
    sint64(value) {
      const tc = protoInt64.enc(value), sign = tc.hi >> 31, lo = tc.lo << 1 ^ sign, hi = (tc.hi << 1 | tc.lo >>> 31) ^ sign;
      return this.writeVarint64(lo, hi);
    }
    /**
     * Write a `uint64` value, an unsigned 64-bit varint.
     */
    uint64(value) {
      const tc = protoInt64.uEnc(value);
      return this.writeVarint64(tc.lo, tc.hi);
    }
    /**
     * Write a 64-bit varint directly into the buffer. Accepts the value as
     * split low/high 32-bit words.
     *
     * Ported from varint64write() to avoid the intermediate number[] buffer.
     * See https://github.com/protocolbuffers/protobuf/blob/8a71927d74a4ce34efe2d8769fda198f52d20d12/js/experimental/runtime/kernel/writer.js#L344
     */
    writeVarint64(lo, hi) {
      this.ensureCapacity(10);
      const buf = this.buffer;
      let pos = this.pos;
      for (let i2 = 0; i2 < 28; i2 = i2 + 7) {
        const shift = lo >>> i2;
        const hasNext = !(shift >>> 7 == 0 && hi == 0);
        buf[pos++] = (hasNext ? shift | 128 : shift) & 255;
        if (!hasNext) {
          this.pos = pos;
          return this;
        }
      }
      const splitBits = lo >>> 28 & 15 | (hi & 7) << 4;
      const hasMoreBits = !(hi >> 3 == 0);
      buf[pos++] = (hasMoreBits ? splitBits | 128 : splitBits) & 255;
      if (!hasMoreBits) {
        this.pos = pos;
        return this;
      }
      for (let i2 = 3; i2 < 31; i2 = i2 + 7) {
        const shift = hi >>> i2;
        const hasNext = !(shift >>> 7 == 0);
        buf[pos++] = (hasNext ? shift | 128 : shift) & 255;
        if (!hasNext) {
          this.pos = pos;
          return this;
        }
      }
      buf[pos++] = hi >>> 31 & 1;
      this.pos = pos;
      return this;
    }
  };
  var INITIAL_SIZE = 128;
  var DEFAULT_LEN_PREFIX_SIZE = 1;
  var EMPTY_BUFFER = new Uint8Array(0);
  var EMPTY_VIEW = new DataView(EMPTY_BUFFER.buffer);
  var ASCII_MAX_LENGTH = 32;
  function varint32Size(value) {
    if (value < 128)
      return 1;
    if (value < 16384)
      return 2;
    if (value < 2097152)
      return 3;
    if (value < 268435456)
      return 4;
    return 5;
  }
  var BinaryReader = class {
    constructor(buf, decodeUtf8 = getTextEncoding().decodeUtf8) {
      this.decodeUtf8 = decodeUtf8;
      this.varint64Lo = 0;
      this.varint64Hi = 0;
      this.varint64 = varint64read;
      this.uint32 = varint32read;
      this.buf = buf;
      this.len = buf.length;
      this.pos = 0;
      this.view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    }
    /**
     * Reads a tag - field number and wire type. Tags are uint32 varints; values
     * that do not fit in uint32 are rejected.
     */
    tag() {
      const start = this.pos;
      const tag = this.uint32();
      const bytesRead = this.pos - start;
      if (bytesRead > 5 || bytesRead == 5 && this.buf[this.pos - 1] > 15) {
        throw new Error("illegal tag: varint overflows uint32");
      }
      const fieldNo = tag >>> 3;
      const wireType = tag & 7;
      if (fieldNo <= 0 || wireType > 5) {
        throw new Error("illegal tag: field no " + fieldNo + " wire type " + wireType);
      }
      return [fieldNo, wireType];
    }
    /**
     * Skip one element and return the skipped data.
     *
     * When skipping StartGroup, provide the tags field number to check for
     * matching field number in the EndGroup tag. Recursion into nested groups
     * is guarded by the `recursionLimit` argument: When the limit is reached,
     * this method throws.
     */
    skip(wireType, fieldNo, recursionLimit = 100) {
      let start = this.pos;
      switch (wireType) {
        case WireType.Varint:
          while (this.buf[this.pos++] & 128) {
          }
          break;
        // @ts-ignore TS7029: Fallthrough case in switch -- ignore instead of expect-error for compiler settings without noFallthroughCasesInSwitch: true
        case WireType.Bit64:
          this.pos += 4;
        case WireType.Bit32:
          this.pos += 4;
          break;
        case WireType.LengthDelimited:
          let len = this.uint32();
          this.pos += len;
          break;
        case WireType.StartGroup:
          if (recursionLimit <= 0) {
            throw new Error("maximum recursion depth reached");
          }
          for (; ; ) {
            const [fn, wt] = this.tag();
            if (wt === WireType.EndGroup) {
              if (fieldNo !== void 0 && fn !== fieldNo) {
                throw new Error("invalid end group tag");
              }
              break;
            }
            this.skip(wt, fn, recursionLimit - 1);
          }
          break;
        default:
          throw new Error("cant skip wire type " + wireType);
      }
      this.assertBounds();
      return this.buf.subarray(start, this.pos);
    }
    /**
     * Throws error if position in byte array is out of range.
     */
    assertBounds() {
      if (this.pos > this.len)
        throw new RangeError("premature EOF");
    }
    /**
     * Read a `int32` field, a signed 32 bit varint.
     */
    int32() {
      return this.uint32() | 0;
    }
    /**
     * Read a `sint32` field, a signed, zigzag-encoded 32-bit varint.
     */
    sint32() {
      let zze = this.uint32();
      return zze >>> 1 ^ -(zze & 1);
    }
    /**
     * Read a `int64` field, a signed 64-bit varint.
     */
    int64() {
      this.varint64();
      return protoInt64.dec(this.varint64Lo, this.varint64Hi);
    }
    /**
     * Read a `uint64` field, an unsigned 64-bit varint.
     */
    uint64() {
      this.varint64();
      return protoInt64.uDec(this.varint64Lo, this.varint64Hi);
    }
    /**
     * Read a `sint64` field, a signed, zig-zag-encoded 64-bit varint.
     */
    sint64() {
      this.varint64();
      let lo = this.varint64Lo;
      let hi = this.varint64Hi;
      let s = -(lo & 1);
      lo = (lo >>> 1 | (hi & 1) << 31) ^ s;
      hi = hi >>> 1 ^ s;
      return protoInt64.dec(lo, hi);
    }
    /**
     * Read a `bool` field, a variant.
     */
    bool() {
      const b = this.buf[this.pos];
      if (b < 128) {
        this.pos++;
        return b !== 0;
      }
      this.varint64();
      return this.varint64Lo !== 0 || this.varint64Hi !== 0;
    }
    /**
     * Read a `fixed32` field, an unsigned, fixed-length 32-bit integer.
     */
    fixed32() {
      return this.view.getUint32((this.pos += 4) - 4, true);
    }
    /**
     * Read a `sfixed32` field, a signed, fixed-length 32-bit integer.
     */
    sfixed32() {
      return this.view.getInt32((this.pos += 4) - 4, true);
    }
    /**
     * Read a `fixed64` field, an unsigned, fixed-length 64 bit integer.
     */
    fixed64() {
      return protoInt64.uDec(this.sfixed32(), this.sfixed32());
    }
    /**
     * Read a `fixed64` field, a signed, fixed-length 64-bit integer.
     */
    sfixed64() {
      return protoInt64.dec(this.sfixed32(), this.sfixed32());
    }
    /**
     * Read a `float` field, 32-bit floating point number.
     */
    float() {
      return this.view.getFloat32((this.pos += 4) - 4, true);
    }
    /**
     * Read a `double` field, a 64-bit floating point number.
     */
    double() {
      return this.view.getFloat64((this.pos += 8) - 8, true);
    }
    /**
     * Read a `bytes` field, length-delimited arbitrary data.
     */
    bytes() {
      let len = this.uint32(), start = this.pos;
      this.pos += len;
      this.assertBounds();
      return this.buf.subarray(start, start + len);
    }
    /**
     * Read a `string` field, length-delimited data converted to UTF-8 text. If
     * `strict` is true, throw on invalid UTF-8 instead of substituting U+FFFD.
     */
    string(strict) {
      const len = this.uint32();
      const start = this.pos;
      this.pos += len;
      this.assertBounds();
      const buf = this.buf;
      if (len <= ASCII_MAX_LENGTH) {
        const codes = new Array(len);
        for (let i2 = 0; i2 < len; i2++) {
          const byte = buf[start + i2];
          if (byte > 127) {
            return this.decodeUtf8(buf.subarray(start, this.pos), strict);
          }
          codes[i2] = byte;
        }
        return String.fromCharCode.apply(String, codes);
      }
      return this.decodeUtf8(buf.subarray(start, this.pos), strict);
    }
  };
  function assertInt32(arg) {
    if (typeof arg == "string") {
      arg = Number(arg);
    } else if (typeof arg != "number") {
      throw new Error("invalid int32: " + typeof arg);
    }
    if (!Number.isInteger(arg) || arg > INT32_MAX || arg < INT32_MIN)
      throw new Error("invalid int32: " + arg);
  }
  function assertUInt32(arg) {
    if (typeof arg == "string") {
      arg = Number(arg);
    } else if (typeof arg != "number") {
      throw new Error("invalid uint32: " + typeof arg);
    }
    if (!Number.isInteger(arg) || arg > UINT32_MAX || arg < 0)
      throw new Error("invalid uint32: " + arg);
  }
  function assertFloat32(arg) {
    if (typeof arg == "string") {
      const o = arg;
      arg = Number(arg);
      if (Number.isNaN(arg) && o !== "NaN") {
        throw new Error("invalid float32: " + o);
      }
    } else if (typeof arg != "number") {
      throw new Error("invalid float32: " + typeof arg);
    }
    if (!Number.isFinite(Math.fround(arg)) && Number.isFinite(arg)) {
      throw new Error("invalid float32: " + arg);
    }
  }

  // node_modules/@bufbuild/protobuf/dist/esm/reflect/message.js
  var NULL_VALUE = 0;
  function localMessageMapper(field) {
    if (usesJsonRepresentation(field)) {
      return {
        toMessage: (local) => wktStructToReflect(local),
        toLocal: (message) => wktStructToLocal(message)
      };
    }
    if (field.fieldKind == "message" && !field.oneof && isWrapperDesc(field.message)) {
      const wrapperDesc = field.message;
      const valueLocalName = wrapperDesc.fields[0].localName;
      return {
        toMessage: (local) => {
          const message = create(wrapperDesc);
          if (local !== void 0) {
            message[valueLocalName] = local;
          }
          return message;
        },
        toLocal: (message) => message[valueLocalName]
      };
    }
    const childDesc = field.message;
    return {
      toMessage: (local) => local === void 0 ? create(childDesc) : local,
      toLocal: (message) => message
    };
  }
  function usesJsonRepresentation(field) {
    return field.message.typeName == "google.protobuf.Struct" && field.parent.typeName != "google.protobuf.Value";
  }
  function wktStructToReflect(json) {
    const struct = {
      $typeName: "google.protobuf.Struct",
      fields: {}
    };
    if (isObject(json)) {
      for (const k of Object.keys(json)) {
        setOwn(struct.fields, k, wktValueToReflect(json[k]));
      }
    }
    return struct;
  }
  function wktStructToLocal(val) {
    const json = {};
    for (const k of Object.keys(val.fields)) {
      setOwn(json, k, wktValueToLocal(val.fields[k]));
    }
    return json;
  }
  function wktValueToLocal(val) {
    switch (val.kind.case) {
      case "structValue":
        return wktStructToLocal(val.kind.value);
      case "listValue":
        return val.kind.value.values.map(wktValueToLocal);
      case "nullValue":
      case void 0:
        return null;
      default:
        return val.kind.value;
    }
  }
  function wktValueToReflect(json) {
    const value = {
      $typeName: "google.protobuf.Value",
      kind: { case: void 0 }
    };
    switch (typeof json) {
      case "number":
        value.kind = { case: "numberValue", value: json };
        break;
      case "string":
        value.kind = { case: "stringValue", value: json };
        break;
      case "boolean":
        value.kind = { case: "boolValue", value: json };
        break;
      case "object":
        if (json === null) {
          value.kind = { case: "nullValue", value: NULL_VALUE };
        } else if (Array.isArray(json)) {
          const listValue = {
            $typeName: "google.protobuf.ListValue",
            values: []
          };
          if (Array.isArray(json)) {
            for (const e of json) {
              listValue.values.push(wktValueToReflect(e));
            }
          }
          value.kind = {
            case: "listValue",
            value: listValue
          };
        } else {
          value.kind = {
            case: "structValue",
            value: wktStructToReflect(json)
          };
        }
        break;
    }
    return value;
  }

  // node_modules/@bufbuild/protobuf/dist/esm/wire/base64-encoding.js
  var nativeSetFromBase64 = Uint8Array.prototype.setFromBase64;
  function base64Decode(base64Str) {
    const len = base64Str.length;
    let size = len - (len + 3 >> 2);
    if ((len & 3) == 0 && base64Str[len - 1] == "=") {
      size -= base64Str[len - 2] == "=" ? 2 : 1;
    }
    const bytes = new Uint8Array(size);
    let written = -1;
    if (nativeSetFromBase64) {
      try {
        const result = nativeSetFromBase64.call(bytes, base64Str);
        if (result.read == len) {
          written = result.written;
        }
      } catch (_a2) {
      }
    }
    if (written < 0) {
      written = setFromBase64(bytes, base64Str);
    }
    return written == size ? bytes : bytes.subarray(0, written);
  }
  function setFromBase64(bytes, base64Str) {
    const table2 = getDecodeTable();
    let bytePos = 0, groupPos = 0, b, p = 0;
    for (let i2 = 0; i2 < base64Str.length; i2++) {
      b = table2[base64Str.charCodeAt(i2)];
      if (b === void 0) {
        switch (base64Str[i2]) {
          // @ts-ignore TS7029: Fallthrough case in switch -- ignore instead of expect-error for compiler settings without noFallthroughCasesInSwitch: true
          case "=":
            groupPos = 0;
          // reset state when padding found
          case "\n":
          case "\r":
          case "	":
          case " ":
            continue;
          // skip white-space, and padding
          default:
            throw Error("invalid base64 string");
        }
      }
      switch (groupPos) {
        case 0:
          p = b;
          groupPos = 1;
          break;
        case 1:
          bytes[bytePos++] = p << 2 | (b & 48) >> 4;
          p = b;
          groupPos = 2;
          break;
        case 2:
          bytes[bytePos++] = (p & 15) << 4 | (b & 60) >> 2;
          p = b;
          groupPos = 3;
          break;
        case 3:
          bytes[bytePos++] = (p & 3) << 6 | b;
          groupPos = 0;
          break;
      }
    }
    if (groupPos == 1)
      throw Error("invalid base64 string");
    return bytePos;
  }
  var nativeToBase64 = Uint8Array.prototype.toBase64;
  var encodeTableStd;
  var encodeTableUrl;
  var decodeTable;
  function getEncodeTable(encoding) {
    if (!encodeTableStd) {
      encodeTableStd = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".split("");
      encodeTableUrl = encodeTableStd.slice(0, -2).concat("-", "_");
    }
    return encoding == "url" ? (
      // biome-ignore lint/style/noNonNullAssertion: TS fails to narrow down
      encodeTableUrl
    ) : encodeTableStd;
  }
  function getDecodeTable() {
    if (!decodeTable) {
      decodeTable = [];
      const encodeTable = getEncodeTable("std");
      for (let i2 = 0; i2 < encodeTable.length; i2++)
        decodeTable[encodeTable[i2].charCodeAt(0)] = i2;
      decodeTable["-".charCodeAt(0)] = encodeTable.indexOf("+");
      decodeTable["_".charCodeAt(0)] = encodeTable.indexOf("/");
    }
    return decodeTable;
  }

  // node_modules/@bufbuild/protobuf/dist/esm/reflect/names.js
  function protoCamelCase(snakeCase) {
    let capNext = false;
    const b = [];
    for (let i2 = 0; i2 < snakeCase.length; i2++) {
      let c = snakeCase.charAt(i2);
      switch (c) {
        case "_":
          capNext = true;
          break;
        case "0":
        case "1":
        case "2":
        case "3":
        case "4":
        case "5":
        case "6":
        case "7":
        case "8":
        case "9":
          b.push(c);
          capNext = false;
          break;
        default:
          if (capNext) {
            capNext = false;
            c = c.toUpperCase();
          }
          b.push(c);
          break;
      }
    }
    return b.join("");
  }
  var reservedObjectProperties = /* @__PURE__ */ new Set([
    // names reserved by JavaScript
    "constructor",
    "toString",
    "toJSON",
    "valueOf"
  ]);
  function safeObjectProperty(name) {
    return reservedObjectProperties.has(name) ? name + "$" : name;
  }

  // node_modules/@bufbuild/protobuf/dist/esm/codegenv2/restore-json-names.js
  function restoreJsonNames(message) {
    for (const f of message.field) {
      if (!unsafeIsSetExplicit(f, "jsonName")) {
        f.jsonName = protoCamelCase(f.name);
      }
    }
    message.nestedType.forEach(restoreJsonNames);
  }

  // node_modules/@bufbuild/protobuf/dist/esm/wire/text-format.js
  function parseTextFormatEnumValue(descEnum, value) {
    const enumValue = descEnum.values.find((v) => v.name === value);
    if (!enumValue) {
      throw new Error(`cannot parse ${descEnum} default value: ${value}`);
    }
    return enumValue.number;
  }
  function parseTextFormatScalarValue(type, value) {
    switch (type) {
      case ScalarType.STRING:
        return value;
      case ScalarType.BYTES: {
        const u = unescapeBytesDefaultValue(value);
        if (u === false) {
          throw new Error(`cannot parse ${ScalarType[type]} default value: ${value}`);
        }
        return u;
      }
      case ScalarType.INT64:
      case ScalarType.SFIXED64:
      case ScalarType.SINT64:
        return protoInt64.parse(value);
      case ScalarType.UINT64:
      case ScalarType.FIXED64:
        return protoInt64.uParse(value);
      case ScalarType.DOUBLE:
      case ScalarType.FLOAT:
        switch (value) {
          case "inf":
            return Number.POSITIVE_INFINITY;
          case "-inf":
            return Number.NEGATIVE_INFINITY;
          case "nan":
            return Number.NaN;
          default:
            return parseFloat(value);
        }
      case ScalarType.BOOL:
        return value === "true";
      case ScalarType.INT32:
      case ScalarType.UINT32:
      case ScalarType.SINT32:
      case ScalarType.FIXED32:
      case ScalarType.SFIXED32:
        return parseInt(value, 10);
    }
  }
  function unescapeBytesDefaultValue(str) {
    const b = [];
    const input = {
      tail: str,
      c: "",
      next() {
        if (this.tail.length == 0) {
          return false;
        }
        this.c = this.tail[0];
        this.tail = this.tail.substring(1);
        return true;
      },
      take(n) {
        if (this.tail.length >= n) {
          const r = this.tail.substring(0, n);
          this.tail = this.tail.substring(n);
          return r;
        }
        return false;
      }
    };
    while (input.next()) {
      switch (input.c) {
        case "\\":
          if (input.next()) {
            switch (input.c) {
              case "\\":
                b.push(input.c.charCodeAt(0));
                break;
              case "b":
                b.push(8);
                break;
              case "f":
                b.push(12);
                break;
              case "n":
                b.push(10);
                break;
              case "r":
                b.push(13);
                break;
              case "t":
                b.push(9);
                break;
              case "v":
                b.push(11);
                break;
              case "0":
              case "1":
              case "2":
              case "3":
              case "4":
              case "5":
              case "6":
              case "7": {
                const s = input.c;
                const t = input.take(2);
                if (t === false) {
                  return false;
                }
                const n = parseInt(s + t, 8);
                if (Number.isNaN(n)) {
                  return false;
                }
                b.push(n);
                break;
              }
              case "x": {
                const s = input.c;
                const t = input.take(2);
                if (t === false) {
                  return false;
                }
                const n = parseInt(s + t, 16);
                if (Number.isNaN(n)) {
                  return false;
                }
                b.push(n);
                break;
              }
              case "u": {
                const s = input.c;
                const t = input.take(4);
                if (t === false) {
                  return false;
                }
                const n = parseInt(s + t, 16);
                if (Number.isNaN(n)) {
                  return false;
                }
                const chunk = new Uint8Array(4);
                const view = new DataView(chunk.buffer);
                view.setInt32(0, n, true);
                b.push(chunk[0], chunk[1], chunk[2], chunk[3]);
                break;
              }
              case "U": {
                const s = input.c;
                const t = input.take(8);
                if (t === false) {
                  return false;
                }
                const tc = protoInt64.uEnc(s + t);
                const chunk = new Uint8Array(8);
                const view = new DataView(chunk.buffer);
                view.setInt32(0, tc.lo, true);
                view.setInt32(4, tc.hi, true);
                b.push(chunk[0], chunk[1], chunk[2], chunk[3], chunk[4], chunk[5], chunk[6], chunk[7]);
                break;
              }
            }
          }
          break;
        default:
          b.push(input.c.charCodeAt(0));
      }
    }
    return new Uint8Array(b);
  }

  // node_modules/@bufbuild/protobuf/dist/esm/reflect/nested-types.js
  function* nestedTypes(desc) {
    switch (desc.kind) {
      case "file":
        for (const message of desc.messages) {
          yield message;
          yield* nestedTypes(message);
        }
        yield* desc.enums;
        yield* desc.services;
        yield* desc.extensions;
        break;
      case "message":
        for (const message of desc.nestedMessages) {
          yield message;
          yield* nestedTypes(message);
        }
        yield* desc.nestedEnums;
        yield* desc.nestedExtensions;
        break;
    }
  }

  // node_modules/@bufbuild/protobuf/dist/esm/registry.js
  function createEmbeddedFileRegistry(fileDescriptorProto, resolve) {
    return buildFileRegistry([fileDescriptorProto, resolve]);
  }
  function buildFileRegistry(args, check) {
    const registry = createBaseRegistry();
    if (!args.length) {
      return registry;
    }
    if ("$typeName" in args[0] && args[0].$typeName == "google.protobuf.FileDescriptorSet") {
      for (const file of args[0].file) {
        check === null || check === void 0 ? void 0 : check(file);
        addFile(file, registry);
      }
      return registry;
    }
    if ("$typeName" in args[0]) {
      let recurseDeps = function(file) {
        const deps = [];
        for (const protoFileName of file.dependency) {
          if (registry.getFile(protoFileName) != void 0) {
            continue;
          }
          if (seen.has(protoFileName)) {
            continue;
          }
          const dep = resolve(protoFileName);
          if (!dep) {
            throw new Error(`Unable to resolve ${protoFileName}, imported by ${file.name}`);
          }
          if ("kind" in dep) {
            registry.addFile(dep, false, true);
          } else {
            seen.add(dep.name);
            deps.push(dep);
          }
        }
        return deps.concat(...deps.map(recurseDeps));
      };
      const input = args[0];
      const resolve = args[1];
      const seen = /* @__PURE__ */ new Set();
      for (const file of [input, ...recurseDeps(input)].reverse()) {
        check === null || check === void 0 ? void 0 : check(file);
        addFile(file, registry);
      }
    } else {
      for (const fileReg of args) {
        for (const file of fileReg.files) {
          registry.addFile(file);
        }
      }
    }
    return registry;
  }
  function createBaseRegistry() {
    const types = /* @__PURE__ */ new Map();
    const extendees = /* @__PURE__ */ new Map();
    const files = /* @__PURE__ */ new Map();
    return {
      kind: "registry",
      types,
      extendees,
      [Symbol.iterator]() {
        return types.values();
      },
      get files() {
        return files.values();
      },
      addFile(file, skipTypes, withDeps) {
        files.set(file.proto.name, file);
        if (!skipTypes) {
          for (const type of nestedTypes(file)) {
            this.add(type);
          }
        }
        if (withDeps) {
          for (const f of file.dependencies) {
            this.addFile(f, skipTypes, withDeps);
          }
        }
      },
      add(desc) {
        if (desc.kind == "extension") {
          let numberToExt = extendees.get(desc.extendee.typeName);
          if (!numberToExt) {
            extendees.set(
              desc.extendee.typeName,
              // biome-ignore lint/suspicious/noAssignInExpressions: no
              numberToExt = /* @__PURE__ */ new Map()
            );
          }
          numberToExt.set(desc.number, desc);
        }
        types.set(desc.typeName, desc);
      },
      get(typeName) {
        return types.get(typeName);
      },
      getFile(fileName) {
        return files.get(fileName);
      },
      getMessage(typeName) {
        const t = types.get(typeName);
        return (t === null || t === void 0 ? void 0 : t.kind) == "message" ? t : void 0;
      },
      getEnum(typeName) {
        const t = types.get(typeName);
        return (t === null || t === void 0 ? void 0 : t.kind) == "enum" ? t : void 0;
      },
      getExtension(typeName) {
        const t = types.get(typeName);
        return (t === null || t === void 0 ? void 0 : t.kind) == "extension" ? t : void 0;
      },
      getExtensionFor(extendee, no) {
        var _a2;
        return (_a2 = extendees.get(extendee.typeName)) === null || _a2 === void 0 ? void 0 : _a2.get(no);
      },
      getService(typeName) {
        const t = types.get(typeName);
        return (t === null || t === void 0 ? void 0 : t.kind) == "service" ? t : void 0;
      }
    };
  }
  var EDITION_PROTO22 = 998;
  var EDITION_PROTO32 = 999;
  var EDITION_UNSTABLE = 9999;
  var TYPE_STRING = 9;
  var TYPE_GROUP = 10;
  var TYPE_MESSAGE = 11;
  var TYPE_BYTES = 12;
  var TYPE_ENUM = 14;
  var LABEL_REPEATED = 3;
  var LABEL_REQUIRED = 2;
  var JS_STRING = 1;
  var IDEMPOTENCY_UNKNOWN = 0;
  var EXPLICIT = 1;
  var IMPLICIT2 = 2;
  var LEGACY_REQUIRED = 3;
  var PACKED = 1;
  var DELIMITED = 2;
  var OPEN = 1;
  var VERIFY = 2;
  var maximumEdition = 1002;
  var featureDefaults = {
    // EDITION_PROTO2
    998: {
      fieldPresence: 1,
      // EXPLICIT,
      enumType: 2,
      // CLOSED,
      repeatedFieldEncoding: 2,
      // EXPANDED,
      utf8Validation: 3,
      // NONE,
      messageEncoding: 1,
      // LENGTH_PREFIXED,
      jsonFormat: 2,
      // LEGACY_BEST_EFFORT,
      enforceNamingStyle: 2,
      // STYLE_LEGACY,
      defaultSymbolVisibility: 1,
      // EXPORT_ALL,
      enforceProtoLimits: 1
      // LEGACY_NO_EXPLICIT_LIMITS,
    },
    // EDITION_PROTO3
    999: {
      fieldPresence: 2,
      // IMPLICIT,
      enumType: 1,
      // OPEN,
      repeatedFieldEncoding: 1,
      // PACKED,
      utf8Validation: 2,
      // VERIFY,
      messageEncoding: 1,
      // LENGTH_PREFIXED,
      jsonFormat: 1,
      // ALLOW,
      enforceNamingStyle: 2,
      // STYLE_LEGACY,
      defaultSymbolVisibility: 1,
      // EXPORT_ALL,
      enforceProtoLimits: 1
      // LEGACY_NO_EXPLICIT_LIMITS,
    },
    // EDITION_2023
    1e3: {
      fieldPresence: 1,
      // EXPLICIT,
      enumType: 1,
      // OPEN,
      repeatedFieldEncoding: 1,
      // PACKED,
      utf8Validation: 2,
      // VERIFY,
      messageEncoding: 1,
      // LENGTH_PREFIXED,
      jsonFormat: 1,
      // ALLOW,
      enforceNamingStyle: 2,
      // STYLE_LEGACY,
      defaultSymbolVisibility: 1,
      // EXPORT_ALL,
      enforceProtoLimits: 1
      // LEGACY_NO_EXPLICIT_LIMITS,
    },
    // EDITION_2024
    1001: {
      fieldPresence: 1,
      // EXPLICIT,
      enumType: 1,
      // OPEN,
      repeatedFieldEncoding: 1,
      // PACKED,
      utf8Validation: 2,
      // VERIFY,
      messageEncoding: 1,
      // LENGTH_PREFIXED,
      jsonFormat: 1,
      // ALLOW,
      enforceNamingStyle: 1,
      // STYLE2024,
      defaultSymbolVisibility: 2,
      // EXPORT_TOP_LEVEL,
      enforceProtoLimits: 1
      // LEGACY_NO_EXPLICIT_LIMITS,
    },
    // EDITION_2026
    1002: {
      fieldPresence: 1,
      // EXPLICIT,
      enumType: 1,
      // OPEN,
      repeatedFieldEncoding: 1,
      // PACKED,
      utf8Validation: 2,
      // VERIFY,
      messageEncoding: 1,
      // LENGTH_PREFIXED,
      jsonFormat: 1,
      // ALLOW,
      enforceNamingStyle: 3,
      // STYLE2026,
      defaultSymbolVisibility: 4,
      // STRICT,
      enforceProtoLimits: 2
      // PROTO_LIMITS2026,
    }
  };
  function addFile(proto, reg) {
    var _a2, _b2;
    const file = {
      kind: "file",
      proto,
      deprecated: (_b2 = (_a2 = proto.options) === null || _a2 === void 0 ? void 0 : _a2.deprecated) !== null && _b2 !== void 0 ? _b2 : false,
      edition: getFileEdition(proto),
      name: proto.name.replace(/\.proto$/, ""),
      dependencies: findFileDependencies(proto, reg),
      enums: [],
      messages: [],
      extensions: [],
      services: [],
      toString() {
        return `file ${proto.name}`;
      }
    };
    const mapEntriesStore = /* @__PURE__ */ new Map();
    const mapEntries = {
      get(typeName) {
        return mapEntriesStore.get(typeName);
      },
      add(desc) {
        var _a3;
        assert(((_a3 = desc.proto.options) === null || _a3 === void 0 ? void 0 : _a3.mapEntry) === true);
        mapEntriesStore.set(desc.typeName, desc);
      }
    };
    for (const enumProto of proto.enumType) {
      addEnum(enumProto, file, void 0, reg);
    }
    for (const messageProto of proto.messageType) {
      addMessage(messageProto, file, void 0, reg, mapEntries);
    }
    for (const serviceProto of proto.service) {
      addService(serviceProto, file, reg);
    }
    addExtensions(file, reg);
    for (const mapEntry of mapEntriesStore.values()) {
      addFields(mapEntry, reg, mapEntries);
    }
    for (const message of file.messages) {
      addFields(message, reg, mapEntries);
      addExtensions(message, reg);
    }
    reg.addFile(file, true);
  }
  function addExtensions(desc, reg) {
    switch (desc.kind) {
      case "file":
        for (const proto of desc.proto.extension) {
          const ext = newField(proto, desc, reg);
          desc.extensions.push(ext);
          reg.add(ext);
        }
        break;
      case "message":
        for (const proto of desc.proto.extension) {
          const ext = newField(proto, desc, reg);
          desc.nestedExtensions.push(ext);
          reg.add(ext);
        }
        for (const message of desc.nestedMessages) {
          addExtensions(message, reg);
        }
        break;
    }
  }
  function addFields(message, reg, mapEntries) {
    const allOneofs = message.proto.oneofDecl.map((proto) => newOneof(proto, message));
    const oneofsSeen = /* @__PURE__ */ new Set();
    for (const proto of message.proto.field) {
      const oneof = findOneof(proto, allOneofs);
      const field = newField(proto, message, reg, oneof, mapEntries);
      message.fields.push(field);
      message.field[field.localName] = field;
      if (oneof === void 0) {
        message.members.push(field);
      } else {
        oneof.fields.push(field);
        if (!oneofsSeen.has(oneof)) {
          oneofsSeen.add(oneof);
          message.members.push(oneof);
        }
      }
    }
    for (const oneof of allOneofs.filter((o) => oneofsSeen.has(o))) {
      message.oneofs.push(oneof);
    }
    for (const child of message.nestedMessages) {
      addFields(child, reg, mapEntries);
    }
  }
  function addEnum(proto, file, parent, reg) {
    var _a2, _b2, _c, _d, _e, _f, _g;
    var _h, _j;
    const sharedPrefix = findEnumSharedPrefix(proto.name, proto.value);
    const desc = {
      kind: "enum",
      proto,
      deprecated: (_b2 = (_a2 = proto.options) === null || _a2 === void 0 ? void 0 : _a2.deprecated) !== null && _b2 !== void 0 ? _b2 : false,
      file,
      parent,
      open: true,
      name: proto.name,
      typeName: makeTypeName(proto, parent, file),
      value: {},
      values: [],
      sharedPrefix,
      toString() {
        return `enum ${this.typeName}`;
      }
    };
    desc.open = isEnumOpen(desc);
    reg.add(desc);
    for (const p of proto.value) {
      const name = p.name;
      const value = {
        kind: "enum_value",
        proto: p,
        deprecated: (_d = (_c = p.options) === null || _c === void 0 ? void 0 : _c.deprecated) !== null && _d !== void 0 ? _d : false,
        parent: desc,
        name,
        localName: safeObjectProperty(sharedPrefix == void 0 ? name : name.substring(sharedPrefix.length)),
        number: p.number,
        jsonName: (_e = findEnumValueJsonName(p)) !== null && _e !== void 0 ? _e : name,
        toString() {
          return `enum value ${desc.typeName}.${name}`;
        }
      };
      desc.values.push(value);
      (_f = (_h = desc.value)[_j = p.number]) !== null && _f !== void 0 ? _f : _h[_j] = value;
    }
    ((_g = parent === null || parent === void 0 ? void 0 : parent.nestedEnums) !== null && _g !== void 0 ? _g : file.enums).push(desc);
  }
  function addMessage(proto, file, parent, reg, mapEntries) {
    var _a2, _b2, _c, _d;
    const desc = {
      kind: "message",
      proto,
      deprecated: (_b2 = (_a2 = proto.options) === null || _a2 === void 0 ? void 0 : _a2.deprecated) !== null && _b2 !== void 0 ? _b2 : false,
      file,
      parent,
      name: proto.name,
      typeName: makeTypeName(proto, parent, file),
      fields: [],
      field: {},
      oneofs: [],
      members: [],
      nestedEnums: [],
      nestedMessages: [],
      nestedExtensions: [],
      toString() {
        return `message ${this.typeName}`;
      }
    };
    if (((_c = proto.options) === null || _c === void 0 ? void 0 : _c.mapEntry) === true) {
      mapEntries.add(desc);
    } else {
      ((_d = parent === null || parent === void 0 ? void 0 : parent.nestedMessages) !== null && _d !== void 0 ? _d : file.messages).push(desc);
      reg.add(desc);
    }
    for (const enumProto of proto.enumType) {
      addEnum(enumProto, file, desc, reg);
    }
    for (const messageProto of proto.nestedType) {
      addMessage(messageProto, file, desc, reg, mapEntries);
    }
  }
  function addService(proto, file, reg) {
    var _a2, _b2;
    const desc = {
      kind: "service",
      proto,
      deprecated: (_b2 = (_a2 = proto.options) === null || _a2 === void 0 ? void 0 : _a2.deprecated) !== null && _b2 !== void 0 ? _b2 : false,
      file,
      name: proto.name,
      typeName: makeTypeName(proto, void 0, file),
      methods: [],
      method: {},
      toString() {
        return `service ${this.typeName}`;
      }
    };
    file.services.push(desc);
    reg.add(desc);
    for (const methodProto of proto.method) {
      const method = newMethod(methodProto, desc, reg);
      desc.methods.push(method);
      desc.method[method.localName] = method;
    }
  }
  function newMethod(proto, parent, reg) {
    var _a2, _b2, _c, _d;
    let methodKind;
    if (proto.clientStreaming && proto.serverStreaming) {
      methodKind = "bidi_streaming";
    } else if (proto.clientStreaming) {
      methodKind = "client_streaming";
    } else if (proto.serverStreaming) {
      methodKind = "server_streaming";
    } else {
      methodKind = "unary";
    }
    const input = reg.getMessage(trimLeadingDot(proto.inputType));
    const output = reg.getMessage(trimLeadingDot(proto.outputType));
    assert(input, `invalid MethodDescriptorProto: input_type ${proto.inputType} not found`);
    assert(output, `invalid MethodDescriptorProto: output_type ${proto.inputType} not found`);
    const name = proto.name;
    return {
      kind: "rpc",
      proto,
      deprecated: (_b2 = (_a2 = proto.options) === null || _a2 === void 0 ? void 0 : _a2.deprecated) !== null && _b2 !== void 0 ? _b2 : false,
      parent,
      name,
      localName: safeObjectProperty(name.length ? safeObjectProperty(name[0].toLowerCase() + name.substring(1)) : name),
      methodKind,
      input,
      output,
      idempotency: (_d = (_c = proto.options) === null || _c === void 0 ? void 0 : _c.idempotencyLevel) !== null && _d !== void 0 ? _d : IDEMPOTENCY_UNKNOWN,
      toString() {
        return `rpc ${parent.typeName}.${name}`;
      }
    };
  }
  function newOneof(proto, parent) {
    return {
      kind: "oneof",
      proto,
      deprecated: false,
      parent,
      fields: [],
      name: proto.name,
      localName: safeObjectProperty(protoCamelCase(proto.name)),
      toString() {
        return `oneof ${parent.typeName}.${this.name}`;
      }
    };
  }
  function newField(proto, parentOrFile, reg, oneof, mapEntries) {
    var _a2, _b2, _c;
    const isExtension = mapEntries === void 0;
    const field = {
      kind: "field",
      proto,
      deprecated: (_b2 = (_a2 = proto.options) === null || _a2 === void 0 ? void 0 : _a2.deprecated) !== null && _b2 !== void 0 ? _b2 : false,
      name: proto.name,
      number: proto.number,
      scalar: void 0,
      message: void 0,
      enum: void 0,
      presence: getFieldPresence(proto, oneof, isExtension, parentOrFile),
      utf8Validation: isUtf8Validated(proto, parentOrFile),
      listKind: void 0,
      mapKind: void 0,
      mapKey: void 0,
      delimitedEncoding: void 0,
      packed: void 0,
      longAsString: false,
      getDefaultValue: void 0
    };
    let toStr;
    if (isExtension) {
      const file = parentOrFile.kind == "file" ? parentOrFile : parentOrFile.file;
      const parent = parentOrFile.kind == "file" ? void 0 : parentOrFile;
      const typeName = makeTypeName(proto, parent, file);
      field.kind = "extension";
      field.file = file;
      field.parent = parent;
      field.oneof = void 0;
      field.typeName = typeName;
      field.jsonName = `[${typeName}]`;
      toStr = () => `extension ${typeName}`;
      const extendee = reg.getMessage(trimLeadingDot(proto.extendee));
      assert(extendee, `invalid FieldDescriptorProto: extendee ${proto.extendee} not found`);
      field.extendee = extendee;
    } else {
      const parent = parentOrFile;
      assert(parent.kind == "message");
      field.parent = parent;
      field.oneof = oneof;
      field.localName = oneof ? protoCamelCase(proto.name) : safeObjectProperty(protoCamelCase(proto.name));
      field.jsonName = proto.jsonName;
      toStr = () => `field ${parent.typeName}.${proto.name}`;
    }
    Object.defineProperty(field, "toString", {
      value: toStr,
      writable: true,
      enumerable: true,
      configurable: true
    });
    const label = proto.label;
    const type = proto.type;
    const jstype = (_c = proto.options) === null || _c === void 0 ? void 0 : _c.jstype;
    if (label === LABEL_REPEATED) {
      const mapEntry = type == TYPE_MESSAGE ? mapEntries === null || mapEntries === void 0 ? void 0 : mapEntries.get(trimLeadingDot(proto.typeName)) : void 0;
      if (mapEntry) {
        field.fieldKind = "map";
        const { key, value } = findMapEntryFields(mapEntry);
        field.mapKey = key.scalar;
        field.mapKind = value.fieldKind;
        field.message = value.message;
        field.delimitedEncoding = false;
        field.enum = value.enum;
        field.scalar = value.scalar;
        return field;
      }
      field.fieldKind = "list";
      switch (type) {
        case TYPE_MESSAGE:
        case TYPE_GROUP:
          field.listKind = "message";
          field.message = reg.getMessage(trimLeadingDot(proto.typeName));
          assert(field.message);
          field.delimitedEncoding = isDelimitedEncoding(proto, parentOrFile);
          break;
        case TYPE_ENUM:
          field.listKind = "enum";
          field.enum = reg.getEnum(trimLeadingDot(proto.typeName));
          assert(field.enum);
          break;
        default:
          field.listKind = "scalar";
          field.scalar = type;
          field.longAsString = jstype == JS_STRING;
          break;
      }
      field.packed = isPackedField(proto, parentOrFile);
      return field;
    }
    switch (type) {
      case TYPE_MESSAGE:
      case TYPE_GROUP:
        field.fieldKind = "message";
        field.message = reg.getMessage(trimLeadingDot(proto.typeName));
        assert(field.message, `invalid FieldDescriptorProto: type_name ${proto.typeName} not found`);
        field.delimitedEncoding = isDelimitedEncoding(proto, parentOrFile);
        field.getDefaultValue = () => void 0;
        break;
      case TYPE_ENUM: {
        const enumeration = reg.getEnum(trimLeadingDot(proto.typeName));
        assert(enumeration !== void 0, `invalid FieldDescriptorProto: type_name ${proto.typeName} not found`);
        field.fieldKind = "enum";
        field.enum = reg.getEnum(trimLeadingDot(proto.typeName));
        field.getDefaultValue = () => {
          return unsafeIsSetExplicit(proto, "defaultValue") ? parseTextFormatEnumValue(enumeration, proto.defaultValue) : void 0;
        };
        break;
      }
      default: {
        field.fieldKind = "scalar";
        field.scalar = type;
        field.longAsString = jstype == JS_STRING;
        field.getDefaultValue = () => {
          return unsafeIsSetExplicit(proto, "defaultValue") ? parseTextFormatScalarValue(type, proto.defaultValue) : void 0;
        };
        break;
      }
    }
    return field;
  }
  function getFileEdition(proto) {
    switch (proto.syntax) {
      case "":
      case "proto2":
        return EDITION_PROTO22;
      case "proto3":
        return EDITION_PROTO32;
      case "editions":
        if (proto.edition === EDITION_UNSTABLE) {
          return maximumEdition;
        }
        if (proto.edition in featureDefaults) {
          return proto.edition;
        }
        throw new Error(`${proto.name}: unsupported edition`);
      default:
        throw new Error(`${proto.name}: unsupported syntax "${proto.syntax}"`);
    }
  }
  function findFileDependencies(proto, reg) {
    return proto.dependency.map((wantName) => {
      const dep = reg.getFile(wantName);
      if (!dep) {
        throw new Error(`Cannot find ${wantName}, imported by ${proto.name}`);
      }
      return dep;
    });
  }
  function findEnumSharedPrefix(enumName, values) {
    const prefix = camelToSnakeCase(enumName) + "_";
    for (const value of values) {
      if (!value.name.toLowerCase().startsWith(prefix)) {
        return void 0;
      }
      const shortName = value.name.substring(prefix.length);
      if (shortName.length == 0) {
        return void 0;
      }
      if (/^\d/.test(shortName)) {
        return void 0;
      }
    }
    return prefix;
  }
  function findEnumValueJsonName(proto) {
    var _a2, _b2;
    const extensionNumber = 998;
    const fieldNumber = 1;
    let jsonName;
    for (const uf of (_b2 = (_a2 = proto.options) === null || _a2 === void 0 ? void 0 : _a2.$unknown) !== null && _b2 !== void 0 ? _b2 : []) {
      if (uf.no !== extensionNumber || uf.wireType !== WireType.LengthDelimited) {
        continue;
      }
      const reader = new BinaryReader(new BinaryReader(uf.data).bytes());
      while (reader.pos < reader.len) {
        const [no, wireType] = reader.tag();
        if (no === fieldNumber && wireType === WireType.LengthDelimited) {
          jsonName = reader.string();
        } else {
          reader.skip(wireType, no);
        }
      }
    }
    return jsonName;
  }
  function camelToSnakeCase(camel) {
    return (camel.substring(0, 1) + camel.substring(1).replace(/[A-Z]/g, (c) => "_" + c)).toLowerCase();
  }
  function makeTypeName(proto, parent, file) {
    let typeName;
    if (parent) {
      typeName = `${parent.typeName}.${proto.name}`;
    } else if (file.proto.package.length > 0) {
      typeName = `${file.proto.package}.${proto.name}`;
    } else {
      typeName = `${proto.name}`;
    }
    return typeName;
  }
  function trimLeadingDot(typeName) {
    return typeName.startsWith(".") ? typeName.substring(1) : typeName;
  }
  function findOneof(proto, allOneofs) {
    if (!unsafeIsSetExplicit(proto, "oneofIndex")) {
      return void 0;
    }
    if (proto.proto3Optional) {
      return void 0;
    }
    const oneof = allOneofs[proto.oneofIndex];
    assert(oneof, `invalid FieldDescriptorProto: oneof #${proto.oneofIndex} for field #${proto.number} not found`);
    return oneof;
  }
  function getFieldPresence(proto, oneof, isExtension, parent) {
    if (proto.label == LABEL_REQUIRED) {
      return LEGACY_REQUIRED;
    }
    if (proto.label == LABEL_REPEATED) {
      return IMPLICIT2;
    }
    if (!!oneof || proto.proto3Optional) {
      return EXPLICIT;
    }
    if (isExtension) {
      return EXPLICIT;
    }
    const resolved = resolveFeature("fieldPresence", { proto, parent });
    if (resolved == IMPLICIT2 && (proto.type == TYPE_MESSAGE || proto.type == TYPE_GROUP)) {
      return EXPLICIT;
    }
    return resolved;
  }
  function isPackedField(proto, parent) {
    if (proto.label != LABEL_REPEATED) {
      return false;
    }
    switch (proto.type) {
      case TYPE_STRING:
      case TYPE_BYTES:
      case TYPE_GROUP:
      case TYPE_MESSAGE:
        return false;
    }
    const o = proto.options;
    if (o && unsafeIsSetExplicit(o, "packed")) {
      return o.packed;
    }
    return PACKED == resolveFeature("repeatedFieldEncoding", {
      proto,
      parent
    });
  }
  function findMapEntryFields(mapEntry) {
    const key = mapEntry.fields.find((f) => f.number === 1);
    const value = mapEntry.fields.find((f) => f.number === 2);
    assert(key && key.fieldKind == "scalar" && key.scalar != ScalarType.BYTES && key.scalar != ScalarType.FLOAT && key.scalar != ScalarType.DOUBLE && value && value.fieldKind != "list" && value.fieldKind != "map");
    return { key, value };
  }
  function isEnumOpen(desc) {
    var _a2;
    return OPEN == resolveFeature("enumType", {
      proto: desc.proto,
      parent: (_a2 = desc.parent) !== null && _a2 !== void 0 ? _a2 : desc.file
    });
  }
  function isDelimitedEncoding(proto, parent) {
    if (proto.type == TYPE_GROUP) {
      return true;
    }
    return DELIMITED == resolveFeature("messageEncoding", {
      proto,
      parent
    });
  }
  function isUtf8Validated(proto, parent) {
    return VERIFY == resolveFeature("utf8Validation", {
      proto,
      parent
    });
  }
  function resolveFeature(name, ref) {
    var _a2, _b2;
    const featureSet = (_a2 = ref.proto.options) === null || _a2 === void 0 ? void 0 : _a2.features;
    if (featureSet) {
      const val = featureSet[name];
      if (val != 0) {
        return val;
      }
    }
    if ("kind" in ref) {
      if (ref.kind == "message") {
        return resolveFeature(name, (_b2 = ref.parent) !== null && _b2 !== void 0 ? _b2 : ref.file);
      }
      const editionDefaults = featureDefaults[ref.edition];
      if (!editionDefaults) {
        throw new Error(`feature default for edition ${ref.edition} not found`);
      }
      return editionDefaults[name];
    }
    return resolveFeature(name, ref.parent);
  }
  function assert(condition, msg) {
    if (!condition) {
      throw new Error(msg);
    }
  }

  // node_modules/@bufbuild/protobuf/dist/esm/codegenv2/boot.js
  function boot(boot2) {
    const root2 = bootFileDescriptorProto(boot2);
    root2.messageType.forEach(restoreJsonNames);
    const reg = createEmbeddedFileRegistry(root2, () => void 0);
    return reg.getFile(root2.name);
  }
  function bootFileDescriptorProto(init) {
    const proto = /* @__PURE__ */ Object.create({
      syntax: "",
      edition: 0
    });
    return Object.assign(proto, Object.assign(Object.assign({ $typeName: "google.protobuf.FileDescriptorProto", dependency: [], publicDependency: [], weakDependency: [], optionDependency: [], service: [], extension: [] }, init), { messageType: init.messageType.map(bootDescriptorProto), enumType: init.enumType.map(bootEnumDescriptorProto) }));
  }
  function bootDescriptorProto(init) {
    var _a2, _b2, _c, _d, _e, _f, _g, _h;
    const proto = /* @__PURE__ */ Object.create({
      visibility: 0
    });
    return Object.assign(proto, {
      $typeName: "google.protobuf.DescriptorProto",
      name: init.name,
      field: (_b2 = (_a2 = init.field) === null || _a2 === void 0 ? void 0 : _a2.map(bootFieldDescriptorProto)) !== null && _b2 !== void 0 ? _b2 : [],
      extension: [],
      nestedType: (_d = (_c = init.nestedType) === null || _c === void 0 ? void 0 : _c.map(bootDescriptorProto)) !== null && _d !== void 0 ? _d : [],
      enumType: (_f = (_e = init.enumType) === null || _e === void 0 ? void 0 : _e.map(bootEnumDescriptorProto)) !== null && _f !== void 0 ? _f : [],
      extensionRange: (_h = (_g = init.extensionRange) === null || _g === void 0 ? void 0 : _g.map((e) => Object.assign({ $typeName: "google.protobuf.DescriptorProto.ExtensionRange" }, e))) !== null && _h !== void 0 ? _h : [],
      oneofDecl: [],
      reservedRange: [],
      reservedName: []
    });
  }
  function bootFieldDescriptorProto(init) {
    const proto = /* @__PURE__ */ Object.create({
      label: 1,
      typeName: "",
      extendee: "",
      defaultValue: "",
      oneofIndex: 0,
      jsonName: "",
      proto3Optional: false
    });
    return Object.assign(proto, Object.assign(Object.assign({ $typeName: "google.protobuf.FieldDescriptorProto" }, init), { options: init.options ? bootFieldOptions(init.options) : void 0 }));
  }
  function bootFieldOptions(init) {
    var _a2, _b2, _c;
    const proto = /* @__PURE__ */ Object.create({
      ctype: 0,
      packed: false,
      jstype: 0,
      lazy: false,
      unverifiedLazy: false,
      deprecated: false,
      weak: false,
      debugRedact: false,
      retention: 0
    });
    return Object.assign(proto, Object.assign(Object.assign({ $typeName: "google.protobuf.FieldOptions" }, init), { targets: (_a2 = init.targets) !== null && _a2 !== void 0 ? _a2 : [], editionDefaults: (_c = (_b2 = init.editionDefaults) === null || _b2 === void 0 ? void 0 : _b2.map((e) => Object.assign({ $typeName: "google.protobuf.FieldOptions.EditionDefault" }, e))) !== null && _c !== void 0 ? _c : [], uninterpretedOption: [] }));
  }
  function bootEnumDescriptorProto(init) {
    const proto = /* @__PURE__ */ Object.create({
      visibility: 0
    });
    return Object.assign(proto, {
      $typeName: "google.protobuf.EnumDescriptorProto",
      name: init.name,
      reservedName: [],
      reservedRange: [],
      value: init.value.map((e) => Object.assign({ $typeName: "google.protobuf.EnumValueDescriptorProto" }, e))
    });
  }

  // node_modules/@bufbuild/protobuf/dist/esm/codegenv2/message.js
  function messageDesc(file, path, ...paths) {
    return paths.reduce((acc, cur) => acc.nestedMessages[cur], file.messages[path]);
  }

  // node_modules/@bufbuild/protobuf/dist/esm/wkt/google/protobuf/descriptor_pb.js
  var file_google_protobuf_descriptor = /* @__PURE__ */ boot({ "name": "google/protobuf/descriptor.proto", "package": "google.protobuf", "messageType": [{ "name": "FileDescriptorSet", "field": [{ "name": "file", "number": 1, "type": 11, "label": 3, "typeName": ".google.protobuf.FileDescriptorProto" }], "extensionRange": [{ "start": 536e6, "end": 536000001 }] }, { "name": "FileDescriptorProto", "field": [{ "name": "name", "number": 1, "type": 9, "label": 1 }, { "name": "package", "number": 2, "type": 9, "label": 1 }, { "name": "dependency", "number": 3, "type": 9, "label": 3 }, { "name": "public_dependency", "number": 10, "type": 5, "label": 3 }, { "name": "weak_dependency", "number": 11, "type": 5, "label": 3 }, { "name": "option_dependency", "number": 15, "type": 9, "label": 3 }, { "name": "message_type", "number": 4, "type": 11, "label": 3, "typeName": ".google.protobuf.DescriptorProto" }, { "name": "enum_type", "number": 5, "type": 11, "label": 3, "typeName": ".google.protobuf.EnumDescriptorProto" }, { "name": "service", "number": 6, "type": 11, "label": 3, "typeName": ".google.protobuf.ServiceDescriptorProto" }, { "name": "extension", "number": 7, "type": 11, "label": 3, "typeName": ".google.protobuf.FieldDescriptorProto" }, { "name": "options", "number": 8, "type": 11, "label": 1, "typeName": ".google.protobuf.FileOptions" }, { "name": "source_code_info", "number": 9, "type": 11, "label": 1, "typeName": ".google.protobuf.SourceCodeInfo" }, { "name": "syntax", "number": 12, "type": 9, "label": 1 }, { "name": "edition", "number": 14, "type": 14, "label": 1, "typeName": ".google.protobuf.Edition" }] }, { "name": "DescriptorProto", "field": [{ "name": "name", "number": 1, "type": 9, "label": 1 }, { "name": "field", "number": 2, "type": 11, "label": 3, "typeName": ".google.protobuf.FieldDescriptorProto" }, { "name": "extension", "number": 6, "type": 11, "label": 3, "typeName": ".google.protobuf.FieldDescriptorProto" }, { "name": "nested_type", "number": 3, "type": 11, "label": 3, "typeName": ".google.protobuf.DescriptorProto" }, { "name": "enum_type", "number": 4, "type": 11, "label": 3, "typeName": ".google.protobuf.EnumDescriptorProto" }, { "name": "extension_range", "number": 5, "type": 11, "label": 3, "typeName": ".google.protobuf.DescriptorProto.ExtensionRange" }, { "name": "oneof_decl", "number": 8, "type": 11, "label": 3, "typeName": ".google.protobuf.OneofDescriptorProto" }, { "name": "options", "number": 7, "type": 11, "label": 1, "typeName": ".google.protobuf.MessageOptions" }, { "name": "reserved_range", "number": 9, "type": 11, "label": 3, "typeName": ".google.protobuf.DescriptorProto.ReservedRange" }, { "name": "reserved_name", "number": 10, "type": 9, "label": 3 }, { "name": "visibility", "number": 11, "type": 14, "label": 1, "typeName": ".google.protobuf.SymbolVisibility" }], "nestedType": [{ "name": "ExtensionRange", "field": [{ "name": "start", "number": 1, "type": 5, "label": 1 }, { "name": "end", "number": 2, "type": 5, "label": 1 }, { "name": "options", "number": 3, "type": 11, "label": 1, "typeName": ".google.protobuf.ExtensionRangeOptions" }] }, { "name": "ReservedRange", "field": [{ "name": "start", "number": 1, "type": 5, "label": 1 }, { "name": "end", "number": 2, "type": 5, "label": 1 }] }] }, { "name": "ExtensionRangeOptions", "field": [{ "name": "uninterpreted_option", "number": 999, "type": 11, "label": 3, "typeName": ".google.protobuf.UninterpretedOption" }, { "name": "declaration", "number": 2, "type": 11, "label": 3, "typeName": ".google.protobuf.ExtensionRangeOptions.Declaration", "options": { "retention": 2 } }, { "name": "features", "number": 50, "type": 11, "label": 1, "typeName": ".google.protobuf.FeatureSet" }, { "name": "verification", "number": 3, "type": 14, "label": 1, "typeName": ".google.protobuf.ExtensionRangeOptions.VerificationState", "defaultValue": "UNVERIFIED", "options": { "retention": 2 } }], "nestedType": [{ "name": "Declaration", "field": [{ "name": "number", "number": 1, "type": 5, "label": 1 }, { "name": "full_name", "number": 2, "type": 9, "label": 1 }, { "name": "type", "number": 3, "type": 9, "label": 1 }, { "name": "reserved", "number": 5, "type": 8, "label": 1 }, { "name": "repeated", "number": 6, "type": 8, "label": 1 }] }], "enumType": [{ "name": "VerificationState", "value": [{ "name": "DECLARATION", "number": 0 }, { "name": "UNVERIFIED", "number": 1 }] }], "extensionRange": [{ "start": 990, "end": 999 }, { "start": 1e3, "end": 536870912 }] }, { "name": "FieldDescriptorProto", "field": [{ "name": "name", "number": 1, "type": 9, "label": 1 }, { "name": "number", "number": 3, "type": 5, "label": 1 }, { "name": "label", "number": 4, "type": 14, "label": 1, "typeName": ".google.protobuf.FieldDescriptorProto.Label" }, { "name": "type", "number": 5, "type": 14, "label": 1, "typeName": ".google.protobuf.FieldDescriptorProto.Type" }, { "name": "type_name", "number": 6, "type": 9, "label": 1 }, { "name": "extendee", "number": 2, "type": 9, "label": 1 }, { "name": "default_value", "number": 7, "type": 9, "label": 1 }, { "name": "oneof_index", "number": 9, "type": 5, "label": 1 }, { "name": "json_name", "number": 10, "type": 9, "label": 1 }, { "name": "options", "number": 8, "type": 11, "label": 1, "typeName": ".google.protobuf.FieldOptions" }, { "name": "proto3_optional", "number": 17, "type": 8, "label": 1 }], "enumType": [{ "name": "Type", "value": [{ "name": "TYPE_DOUBLE", "number": 1 }, { "name": "TYPE_FLOAT", "number": 2 }, { "name": "TYPE_INT64", "number": 3 }, { "name": "TYPE_UINT64", "number": 4 }, { "name": "TYPE_INT32", "number": 5 }, { "name": "TYPE_FIXED64", "number": 6 }, { "name": "TYPE_FIXED32", "number": 7 }, { "name": "TYPE_BOOL", "number": 8 }, { "name": "TYPE_STRING", "number": 9 }, { "name": "TYPE_GROUP", "number": 10 }, { "name": "TYPE_MESSAGE", "number": 11 }, { "name": "TYPE_BYTES", "number": 12 }, { "name": "TYPE_UINT32", "number": 13 }, { "name": "TYPE_ENUM", "number": 14 }, { "name": "TYPE_SFIXED32", "number": 15 }, { "name": "TYPE_SFIXED64", "number": 16 }, { "name": "TYPE_SINT32", "number": 17 }, { "name": "TYPE_SINT64", "number": 18 }] }, { "name": "Label", "value": [{ "name": "LABEL_OPTIONAL", "number": 1 }, { "name": "LABEL_REPEATED", "number": 3 }, { "name": "LABEL_REQUIRED", "number": 2 }] }] }, { "name": "OneofDescriptorProto", "field": [{ "name": "name", "number": 1, "type": 9, "label": 1 }, { "name": "options", "number": 2, "type": 11, "label": 1, "typeName": ".google.protobuf.OneofOptions" }] }, { "name": "EnumDescriptorProto", "field": [{ "name": "name", "number": 1, "type": 9, "label": 1 }, { "name": "value", "number": 2, "type": 11, "label": 3, "typeName": ".google.protobuf.EnumValueDescriptorProto" }, { "name": "options", "number": 3, "type": 11, "label": 1, "typeName": ".google.protobuf.EnumOptions" }, { "name": "reserved_range", "number": 4, "type": 11, "label": 3, "typeName": ".google.protobuf.EnumDescriptorProto.EnumReservedRange" }, { "name": "reserved_name", "number": 5, "type": 9, "label": 3 }, { "name": "visibility", "number": 6, "type": 14, "label": 1, "typeName": ".google.protobuf.SymbolVisibility" }], "nestedType": [{ "name": "EnumReservedRange", "field": [{ "name": "start", "number": 1, "type": 5, "label": 1 }, { "name": "end", "number": 2, "type": 5, "label": 1 }] }] }, { "name": "EnumValueDescriptorProto", "field": [{ "name": "name", "number": 1, "type": 9, "label": 1 }, { "name": "number", "number": 2, "type": 5, "label": 1 }, { "name": "options", "number": 3, "type": 11, "label": 1, "typeName": ".google.protobuf.EnumValueOptions" }] }, { "name": "ServiceDescriptorProto", "field": [{ "name": "name", "number": 1, "type": 9, "label": 1 }, { "name": "method", "number": 2, "type": 11, "label": 3, "typeName": ".google.protobuf.MethodDescriptorProto" }, { "name": "options", "number": 3, "type": 11, "label": 1, "typeName": ".google.protobuf.ServiceOptions" }] }, { "name": "MethodDescriptorProto", "field": [{ "name": "name", "number": 1, "type": 9, "label": 1 }, { "name": "input_type", "number": 2, "type": 9, "label": 1 }, { "name": "output_type", "number": 3, "type": 9, "label": 1 }, { "name": "options", "number": 4, "type": 11, "label": 1, "typeName": ".google.protobuf.MethodOptions" }, { "name": "client_streaming", "number": 5, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "server_streaming", "number": 6, "type": 8, "label": 1, "defaultValue": "false" }] }, { "name": "FileOptions", "field": [{ "name": "java_package", "number": 1, "type": 9, "label": 1 }, { "name": "java_outer_classname", "number": 8, "type": 9, "label": 1 }, { "name": "java_multiple_files", "number": 10, "type": 8, "label": 1, "defaultValue": "false", "options": {} }, { "name": "java_generate_equals_and_hash", "number": 20, "type": 8, "label": 1, "options": { "deprecated": true } }, { "name": "java_string_check_utf8", "number": 27, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "optimize_for", "number": 9, "type": 14, "label": 1, "typeName": ".google.protobuf.FileOptions.OptimizeMode", "defaultValue": "SPEED" }, { "name": "go_package", "number": 11, "type": 9, "label": 1 }, { "name": "cc_generic_services", "number": 16, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "java_generic_services", "number": 17, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "py_generic_services", "number": 18, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "deprecated", "number": 23, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "cc_enable_arenas", "number": 31, "type": 8, "label": 1, "defaultValue": "true", "options": {} }, { "name": "objc_class_prefix", "number": 36, "type": 9, "label": 1 }, { "name": "csharp_namespace", "number": 37, "type": 9, "label": 1 }, { "name": "swift_prefix", "number": 39, "type": 9, "label": 1 }, { "name": "php_class_prefix", "number": 40, "type": 9, "label": 1 }, { "name": "php_namespace", "number": 41, "type": 9, "label": 1 }, { "name": "php_metadata_namespace", "number": 44, "type": 9, "label": 1 }, { "name": "ruby_package", "number": 45, "type": 9, "label": 1 }, { "name": "features", "number": 50, "type": 11, "label": 1, "typeName": ".google.protobuf.FeatureSet" }, { "name": "uninterpreted_option", "number": 999, "type": 11, "label": 3, "typeName": ".google.protobuf.UninterpretedOption" }], "enumType": [{ "name": "OptimizeMode", "value": [{ "name": "SPEED", "number": 1 }, { "name": "CODE_SIZE", "number": 2 }, { "name": "LITE_RUNTIME", "number": 3 }] }], "extensionRange": [{ "start": 990, "end": 999 }, { "start": 1e3, "end": 536870912 }] }, { "name": "MessageOptions", "field": [{ "name": "message_set_wire_format", "number": 1, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "no_standard_descriptor_accessor", "number": 2, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "deprecated", "number": 3, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "map_entry", "number": 7, "type": 8, "label": 1 }, { "name": "deprecated_legacy_json_field_conflicts", "number": 11, "type": 8, "label": 1, "options": { "deprecated": true } }, { "name": "features", "number": 12, "type": 11, "label": 1, "typeName": ".google.protobuf.FeatureSet" }, { "name": "uninterpreted_option", "number": 999, "type": 11, "label": 3, "typeName": ".google.protobuf.UninterpretedOption" }], "extensionRange": [{ "start": 990, "end": 999 }, { "start": 1e3, "end": 536870912 }] }, { "name": "FieldOptions", "field": [{ "name": "ctype", "number": 1, "type": 14, "label": 1, "typeName": ".google.protobuf.FieldOptions.CType", "defaultValue": "STRING" }, { "name": "packed", "number": 2, "type": 8, "label": 1 }, { "name": "jstype", "number": 6, "type": 14, "label": 1, "typeName": ".google.protobuf.FieldOptions.JSType", "defaultValue": "JS_NORMAL" }, { "name": "lazy", "number": 5, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "unverified_lazy", "number": 15, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "deprecated", "number": 3, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "weak", "number": 10, "type": 8, "label": 1, "defaultValue": "false", "options": { "deprecated": true } }, { "name": "debug_redact", "number": 16, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "retention", "number": 17, "type": 14, "label": 1, "typeName": ".google.protobuf.FieldOptions.OptionRetention" }, { "name": "targets", "number": 19, "type": 14, "label": 3, "typeName": ".google.protobuf.FieldOptions.OptionTargetType" }, { "name": "edition_defaults", "number": 20, "type": 11, "label": 3, "typeName": ".google.protobuf.FieldOptions.EditionDefault" }, { "name": "features", "number": 21, "type": 11, "label": 1, "typeName": ".google.protobuf.FeatureSet" }, { "name": "feature_support", "number": 22, "type": 11, "label": 1, "typeName": ".google.protobuf.FieldOptions.FeatureSupport" }, { "name": "uninterpreted_option", "number": 999, "type": 11, "label": 3, "typeName": ".google.protobuf.UninterpretedOption" }], "nestedType": [{ "name": "EditionDefault", "field": [{ "name": "edition", "number": 3, "type": 14, "label": 1, "typeName": ".google.protobuf.Edition" }, { "name": "value", "number": 2, "type": 9, "label": 1 }] }, { "name": "FeatureSupport", "field": [{ "name": "edition_introduced", "number": 1, "type": 14, "label": 1, "typeName": ".google.protobuf.Edition" }, { "name": "edition_deprecated", "number": 2, "type": 14, "label": 1, "typeName": ".google.protobuf.Edition" }, { "name": "deprecation_warning", "number": 3, "type": 9, "label": 1 }, { "name": "edition_removed", "number": 4, "type": 14, "label": 1, "typeName": ".google.protobuf.Edition" }, { "name": "removal_error", "number": 5, "type": 9, "label": 1 }] }], "enumType": [{ "name": "CType", "value": [{ "name": "STRING", "number": 0 }, { "name": "CORD", "number": 1 }, { "name": "STRING_PIECE", "number": 2 }] }, { "name": "JSType", "value": [{ "name": "JS_NORMAL", "number": 0 }, { "name": "JS_STRING", "number": 1 }, { "name": "JS_NUMBER", "number": 2 }] }, { "name": "OptionRetention", "value": [{ "name": "RETENTION_UNKNOWN", "number": 0 }, { "name": "RETENTION_RUNTIME", "number": 1 }, { "name": "RETENTION_SOURCE", "number": 2 }] }, { "name": "OptionTargetType", "value": [{ "name": "TARGET_TYPE_UNKNOWN", "number": 0 }, { "name": "TARGET_TYPE_FILE", "number": 1 }, { "name": "TARGET_TYPE_EXTENSION_RANGE", "number": 2 }, { "name": "TARGET_TYPE_MESSAGE", "number": 3 }, { "name": "TARGET_TYPE_FIELD", "number": 4 }, { "name": "TARGET_TYPE_ONEOF", "number": 5 }, { "name": "TARGET_TYPE_ENUM", "number": 6 }, { "name": "TARGET_TYPE_ENUM_ENTRY", "number": 7 }, { "name": "TARGET_TYPE_SERVICE", "number": 8 }, { "name": "TARGET_TYPE_METHOD", "number": 9 }] }], "extensionRange": [{ "start": 990, "end": 999 }, { "start": 1e3, "end": 536870912 }] }, { "name": "OneofOptions", "field": [{ "name": "features", "number": 1, "type": 11, "label": 1, "typeName": ".google.protobuf.FeatureSet" }, { "name": "uninterpreted_option", "number": 999, "type": 11, "label": 3, "typeName": ".google.protobuf.UninterpretedOption" }], "extensionRange": [{ "start": 990, "end": 999 }, { "start": 1e3, "end": 536870912 }] }, { "name": "EnumOptions", "field": [{ "name": "allow_alias", "number": 2, "type": 8, "label": 1 }, { "name": "deprecated", "number": 3, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "deprecated_legacy_json_field_conflicts", "number": 6, "type": 8, "label": 1, "options": { "deprecated": true } }, { "name": "features", "number": 7, "type": 11, "label": 1, "typeName": ".google.protobuf.FeatureSet" }, { "name": "uninterpreted_option", "number": 999, "type": 11, "label": 3, "typeName": ".google.protobuf.UninterpretedOption" }], "extensionRange": [{ "start": 990, "end": 999 }, { "start": 1e3, "end": 536870912 }] }, { "name": "EnumValueOptions", "field": [{ "name": "deprecated", "number": 1, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "features", "number": 2, "type": 11, "label": 1, "typeName": ".google.protobuf.FeatureSet" }, { "name": "debug_redact", "number": 3, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "feature_support", "number": 4, "type": 11, "label": 1, "typeName": ".google.protobuf.FieldOptions.FeatureSupport" }, { "name": "uninterpreted_option", "number": 999, "type": 11, "label": 3, "typeName": ".google.protobuf.UninterpretedOption" }], "extensionRange": [{ "start": 990, "end": 999 }, { "start": 1e3, "end": 536870912 }] }, { "name": "ServiceOptions", "field": [{ "name": "features", "number": 34, "type": 11, "label": 1, "typeName": ".google.protobuf.FeatureSet" }, { "name": "deprecated", "number": 33, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "uninterpreted_option", "number": 999, "type": 11, "label": 3, "typeName": ".google.protobuf.UninterpretedOption" }], "extensionRange": [{ "start": 990, "end": 999 }, { "start": 1e3, "end": 536870912 }] }, { "name": "MethodOptions", "field": [{ "name": "deprecated", "number": 33, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "idempotency_level", "number": 34, "type": 14, "label": 1, "typeName": ".google.protobuf.MethodOptions.IdempotencyLevel", "defaultValue": "IDEMPOTENCY_UNKNOWN" }, { "name": "features", "number": 35, "type": 11, "label": 1, "typeName": ".google.protobuf.FeatureSet" }, { "name": "uninterpreted_option", "number": 999, "type": 11, "label": 3, "typeName": ".google.protobuf.UninterpretedOption" }], "enumType": [{ "name": "IdempotencyLevel", "value": [{ "name": "IDEMPOTENCY_UNKNOWN", "number": 0 }, { "name": "NO_SIDE_EFFECTS", "number": 1 }, { "name": "IDEMPOTENT", "number": 2 }] }], "extensionRange": [{ "start": 990, "end": 999 }, { "start": 1e3, "end": 536870912 }] }, { "name": "UninterpretedOption", "field": [{ "name": "name", "number": 2, "type": 11, "label": 3, "typeName": ".google.protobuf.UninterpretedOption.NamePart" }, { "name": "identifier_value", "number": 3, "type": 9, "label": 1 }, { "name": "positive_int_value", "number": 4, "type": 4, "label": 1 }, { "name": "negative_int_value", "number": 5, "type": 3, "label": 1 }, { "name": "double_value", "number": 6, "type": 1, "label": 1 }, { "name": "string_value", "number": 7, "type": 12, "label": 1 }, { "name": "aggregate_value", "number": 8, "type": 9, "label": 1 }], "nestedType": [{ "name": "NamePart", "field": [{ "name": "name_part", "number": 1, "type": 9, "label": 2 }, { "name": "is_extension", "number": 2, "type": 8, "label": 2 }] }] }, { "name": "FeatureSet", "field": [{ "name": "field_presence", "number": 1, "type": 14, "label": 1, "typeName": ".google.protobuf.FeatureSet.FieldPresence", "options": { "retention": 1, "targets": [4, 1], "editionDefaults": [{ "value": "EXPLICIT", "edition": 900 }, { "value": "IMPLICIT", "edition": 999 }, { "value": "EXPLICIT", "edition": 1e3 }] } }, { "name": "enum_type", "number": 2, "type": 14, "label": 1, "typeName": ".google.protobuf.FeatureSet.EnumType", "options": { "retention": 1, "targets": [6, 1], "editionDefaults": [{ "value": "CLOSED", "edition": 900 }, { "value": "OPEN", "edition": 999 }] } }, { "name": "repeated_field_encoding", "number": 3, "type": 14, "label": 1, "typeName": ".google.protobuf.FeatureSet.RepeatedFieldEncoding", "options": { "retention": 1, "targets": [4, 1], "editionDefaults": [{ "value": "EXPANDED", "edition": 900 }, { "value": "PACKED", "edition": 999 }] } }, { "name": "utf8_validation", "number": 4, "type": 14, "label": 1, "typeName": ".google.protobuf.FeatureSet.Utf8Validation", "options": { "retention": 1, "targets": [4, 1], "editionDefaults": [{ "value": "NONE", "edition": 900 }, { "value": "VERIFY", "edition": 999 }] } }, { "name": "message_encoding", "number": 5, "type": 14, "label": 1, "typeName": ".google.protobuf.FeatureSet.MessageEncoding", "options": { "retention": 1, "targets": [4, 1], "editionDefaults": [{ "value": "LENGTH_PREFIXED", "edition": 900 }] } }, { "name": "json_format", "number": 6, "type": 14, "label": 1, "typeName": ".google.protobuf.FeatureSet.JsonFormat", "options": { "retention": 1, "targets": [3, 6, 1], "editionDefaults": [{ "value": "LEGACY_BEST_EFFORT", "edition": 900 }, { "value": "ALLOW", "edition": 999 }] } }, { "name": "enforce_naming_style", "number": 7, "type": 14, "label": 1, "typeName": ".google.protobuf.FeatureSet.EnforceNamingStyle", "options": { "retention": 2, "targets": [1, 2, 3, 4, 5, 6, 7, 8, 9], "editionDefaults": [{ "value": "STYLE_LEGACY", "edition": 900 }, { "value": "STYLE2024", "edition": 1001 }, { "value": "STYLE2026", "edition": 1002 }] } }, { "name": "default_symbol_visibility", "number": 8, "type": 14, "label": 1, "typeName": ".google.protobuf.FeatureSet.VisibilityFeature.DefaultSymbolVisibility", "options": { "retention": 2, "targets": [1], "editionDefaults": [{ "value": "EXPORT_ALL", "edition": 900 }, { "value": "EXPORT_TOP_LEVEL", "edition": 1001 }, { "value": "STRICT", "edition": 1002 }] } }, { "name": "enforce_proto_limits", "number": 9, "type": 14, "label": 1, "typeName": ".google.protobuf.FeatureSet.ProtoLimitsFeature.EnforceProtoLimits", "options": { "retention": 2, "targets": [6, 3, 4, 5], "editionDefaults": [{ "value": "LEGACY_NO_EXPLICIT_LIMITS", "edition": 900 }, { "value": "PROTO_LIMITS2026", "edition": 1002 }] } }], "nestedType": [{ "name": "VisibilityFeature", "enumType": [{ "name": "DefaultSymbolVisibility", "value": [{ "name": "DEFAULT_SYMBOL_VISIBILITY_UNKNOWN", "number": 0 }, { "name": "EXPORT_ALL", "number": 1 }, { "name": "EXPORT_TOP_LEVEL", "number": 2 }, { "name": "LOCAL_ALL", "number": 3 }, { "name": "STRICT", "number": 4 }] }] }, { "name": "ProtoLimitsFeature", "enumType": [{ "name": "EnforceProtoLimits", "value": [{ "name": "PROTO_LIMITS_UNKNOWN", "number": 0 }, { "name": "LEGACY_NO_EXPLICIT_LIMITS", "number": 1 }, { "name": "PROTO_LIMITS2026", "number": 2 }] }] }], "enumType": [{ "name": "FieldPresence", "value": [{ "name": "FIELD_PRESENCE_UNKNOWN", "number": 0 }, { "name": "EXPLICIT", "number": 1 }, { "name": "IMPLICIT", "number": 2 }, { "name": "LEGACY_REQUIRED", "number": 3 }] }, { "name": "EnumType", "value": [{ "name": "ENUM_TYPE_UNKNOWN", "number": 0 }, { "name": "OPEN", "number": 1 }, { "name": "CLOSED", "number": 2 }] }, { "name": "RepeatedFieldEncoding", "value": [{ "name": "REPEATED_FIELD_ENCODING_UNKNOWN", "number": 0 }, { "name": "PACKED", "number": 1 }, { "name": "EXPANDED", "number": 2 }] }, { "name": "Utf8Validation", "value": [{ "name": "UTF8_VALIDATION_UNKNOWN", "number": 0 }, { "name": "VERIFY", "number": 2 }, { "name": "NONE", "number": 3 }] }, { "name": "MessageEncoding", "value": [{ "name": "MESSAGE_ENCODING_UNKNOWN", "number": 0 }, { "name": "LENGTH_PREFIXED", "number": 1 }, { "name": "DELIMITED", "number": 2 }] }, { "name": "JsonFormat", "value": [{ "name": "JSON_FORMAT_UNKNOWN", "number": 0 }, { "name": "ALLOW", "number": 1 }, { "name": "LEGACY_BEST_EFFORT", "number": 2 }] }, { "name": "EnforceNamingStyle", "value": [{ "name": "ENFORCE_NAMING_STYLE_UNKNOWN", "number": 0 }, { "name": "STYLE2024", "number": 1 }, { "name": "STYLE_LEGACY", "number": 2 }, { "name": "STYLE2026", "number": 3 }] }], "extensionRange": [{ "start": 1e3, "end": 9995 }, { "start": 9995, "end": 1e4 }, { "start": 1e4, "end": 10001 }] }, { "name": "FeatureSetDefaults", "field": [{ "name": "defaults", "number": 1, "type": 11, "label": 3, "typeName": ".google.protobuf.FeatureSetDefaults.FeatureSetEditionDefault" }, { "name": "minimum_edition", "number": 4, "type": 14, "label": 1, "typeName": ".google.protobuf.Edition" }, { "name": "maximum_edition", "number": 5, "type": 14, "label": 1, "typeName": ".google.protobuf.Edition" }], "nestedType": [{ "name": "FeatureSetEditionDefault", "field": [{ "name": "edition", "number": 3, "type": 14, "label": 1, "typeName": ".google.protobuf.Edition" }, { "name": "overridable_features", "number": 4, "type": 11, "label": 1, "typeName": ".google.protobuf.FeatureSet" }, { "name": "fixed_features", "number": 5, "type": 11, "label": 1, "typeName": ".google.protobuf.FeatureSet" }] }] }, { "name": "SourceCodeInfo", "field": [{ "name": "location", "number": 1, "type": 11, "label": 3, "typeName": ".google.protobuf.SourceCodeInfo.Location" }], "nestedType": [{ "name": "Location", "field": [{ "name": "path", "number": 1, "type": 5, "label": 3, "options": { "packed": true } }, { "name": "span", "number": 2, "type": 5, "label": 3, "options": { "packed": true } }, { "name": "leading_comments", "number": 3, "type": 9, "label": 1 }, { "name": "trailing_comments", "number": 4, "type": 9, "label": 1 }, { "name": "leading_detached_comments", "number": 6, "type": 9, "label": 3 }] }], "extensionRange": [{ "start": 536e6, "end": 536000001 }] }, { "name": "GeneratedCodeInfo", "field": [{ "name": "annotation", "number": 1, "type": 11, "label": 3, "typeName": ".google.protobuf.GeneratedCodeInfo.Annotation" }], "nestedType": [{ "name": "Annotation", "field": [{ "name": "path", "number": 1, "type": 5, "label": 3, "options": { "packed": true } }, { "name": "source_file", "number": 2, "type": 9, "label": 1 }, { "name": "begin", "number": 3, "type": 5, "label": 1 }, { "name": "end", "number": 4, "type": 5, "label": 1 }, { "name": "semantic", "number": 5, "type": 14, "label": 1, "typeName": ".google.protobuf.GeneratedCodeInfo.Annotation.Semantic" }], "enumType": [{ "name": "Semantic", "value": [{ "name": "NONE", "number": 0 }, { "name": "SET", "number": 1 }, { "name": "ALIAS", "number": 2 }] }] }] }], "enumType": [{ "name": "Edition", "value": [{ "name": "EDITION_UNKNOWN", "number": 0 }, { "name": "EDITION_LEGACY", "number": 900 }, { "name": "EDITION_PROTO2", "number": 998 }, { "name": "EDITION_PROTO3", "number": 999 }, { "name": "EDITION_2023", "number": 1e3 }, { "name": "EDITION_2024", "number": 1001 }, { "name": "EDITION_2026", "number": 1002 }, { "name": "EDITION_UNSTABLE", "number": 9999 }, { "name": "EDITION_1_TEST_ONLY", "number": 1 }, { "name": "EDITION_2_TEST_ONLY", "number": 2 }, { "name": "EDITION_99997_TEST_ONLY", "number": 99997 }, { "name": "EDITION_99998_TEST_ONLY", "number": 99998 }, { "name": "EDITION_99999_TEST_ONLY", "number": 99999 }, { "name": "EDITION_MAX", "number": 2147483647 }] }, { "name": "SymbolVisibility", "value": [{ "name": "VISIBILITY_UNSET", "number": 0 }, { "name": "VISIBILITY_LOCAL", "number": 1 }, { "name": "VISIBILITY_EXPORT", "number": 2 }] }] });
  var FileDescriptorProtoSchema = /* @__PURE__ */ messageDesc(file_google_protobuf_descriptor, 1);
  var ExtensionRangeOptions_VerificationState;
  (function(ExtensionRangeOptions_VerificationState2) {
    ExtensionRangeOptions_VerificationState2[ExtensionRangeOptions_VerificationState2["DECLARATION"] = 0] = "DECLARATION";
    ExtensionRangeOptions_VerificationState2[ExtensionRangeOptions_VerificationState2["UNVERIFIED"] = 1] = "UNVERIFIED";
  })(ExtensionRangeOptions_VerificationState || (ExtensionRangeOptions_VerificationState = {}));
  var FieldDescriptorProto_Type;
  (function(FieldDescriptorProto_Type2) {
    FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["DOUBLE"] = 1] = "DOUBLE";
    FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["FLOAT"] = 2] = "FLOAT";
    FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["INT64"] = 3] = "INT64";
    FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["UINT64"] = 4] = "UINT64";
    FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["INT32"] = 5] = "INT32";
    FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["FIXED64"] = 6] = "FIXED64";
    FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["FIXED32"] = 7] = "FIXED32";
    FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["BOOL"] = 8] = "BOOL";
    FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["STRING"] = 9] = "STRING";
    FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["GROUP"] = 10] = "GROUP";
    FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["MESSAGE"] = 11] = "MESSAGE";
    FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["BYTES"] = 12] = "BYTES";
    FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["UINT32"] = 13] = "UINT32";
    FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["ENUM"] = 14] = "ENUM";
    FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["SFIXED32"] = 15] = "SFIXED32";
    FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["SFIXED64"] = 16] = "SFIXED64";
    FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["SINT32"] = 17] = "SINT32";
    FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["SINT64"] = 18] = "SINT64";
  })(FieldDescriptorProto_Type || (FieldDescriptorProto_Type = {}));
  var FieldDescriptorProto_Label;
  (function(FieldDescriptorProto_Label2) {
    FieldDescriptorProto_Label2[FieldDescriptorProto_Label2["OPTIONAL"] = 1] = "OPTIONAL";
    FieldDescriptorProto_Label2[FieldDescriptorProto_Label2["REPEATED"] = 3] = "REPEATED";
    FieldDescriptorProto_Label2[FieldDescriptorProto_Label2["REQUIRED"] = 2] = "REQUIRED";
  })(FieldDescriptorProto_Label || (FieldDescriptorProto_Label = {}));
  var FileOptions_OptimizeMode;
  (function(FileOptions_OptimizeMode2) {
    FileOptions_OptimizeMode2[FileOptions_OptimizeMode2["SPEED"] = 1] = "SPEED";
    FileOptions_OptimizeMode2[FileOptions_OptimizeMode2["CODE_SIZE"] = 2] = "CODE_SIZE";
    FileOptions_OptimizeMode2[FileOptions_OptimizeMode2["LITE_RUNTIME"] = 3] = "LITE_RUNTIME";
  })(FileOptions_OptimizeMode || (FileOptions_OptimizeMode = {}));
  var FieldOptions_CType;
  (function(FieldOptions_CType2) {
    FieldOptions_CType2[FieldOptions_CType2["STRING"] = 0] = "STRING";
    FieldOptions_CType2[FieldOptions_CType2["CORD"] = 1] = "CORD";
    FieldOptions_CType2[FieldOptions_CType2["STRING_PIECE"] = 2] = "STRING_PIECE";
  })(FieldOptions_CType || (FieldOptions_CType = {}));
  var FieldOptions_JSType;
  (function(FieldOptions_JSType2) {
    FieldOptions_JSType2[FieldOptions_JSType2["JS_NORMAL"] = 0] = "JS_NORMAL";
    FieldOptions_JSType2[FieldOptions_JSType2["JS_STRING"] = 1] = "JS_STRING";
    FieldOptions_JSType2[FieldOptions_JSType2["JS_NUMBER"] = 2] = "JS_NUMBER";
  })(FieldOptions_JSType || (FieldOptions_JSType = {}));
  var FieldOptions_OptionRetention;
  (function(FieldOptions_OptionRetention2) {
    FieldOptions_OptionRetention2[FieldOptions_OptionRetention2["RETENTION_UNKNOWN"] = 0] = "RETENTION_UNKNOWN";
    FieldOptions_OptionRetention2[FieldOptions_OptionRetention2["RETENTION_RUNTIME"] = 1] = "RETENTION_RUNTIME";
    FieldOptions_OptionRetention2[FieldOptions_OptionRetention2["RETENTION_SOURCE"] = 2] = "RETENTION_SOURCE";
  })(FieldOptions_OptionRetention || (FieldOptions_OptionRetention = {}));
  var FieldOptions_OptionTargetType;
  (function(FieldOptions_OptionTargetType2) {
    FieldOptions_OptionTargetType2[FieldOptions_OptionTargetType2["TARGET_TYPE_UNKNOWN"] = 0] = "TARGET_TYPE_UNKNOWN";
    FieldOptions_OptionTargetType2[FieldOptions_OptionTargetType2["TARGET_TYPE_FILE"] = 1] = "TARGET_TYPE_FILE";
    FieldOptions_OptionTargetType2[FieldOptions_OptionTargetType2["TARGET_TYPE_EXTENSION_RANGE"] = 2] = "TARGET_TYPE_EXTENSION_RANGE";
    FieldOptions_OptionTargetType2[FieldOptions_OptionTargetType2["TARGET_TYPE_MESSAGE"] = 3] = "TARGET_TYPE_MESSAGE";
    FieldOptions_OptionTargetType2[FieldOptions_OptionTargetType2["TARGET_TYPE_FIELD"] = 4] = "TARGET_TYPE_FIELD";
    FieldOptions_OptionTargetType2[FieldOptions_OptionTargetType2["TARGET_TYPE_ONEOF"] = 5] = "TARGET_TYPE_ONEOF";
    FieldOptions_OptionTargetType2[FieldOptions_OptionTargetType2["TARGET_TYPE_ENUM"] = 6] = "TARGET_TYPE_ENUM";
    FieldOptions_OptionTargetType2[FieldOptions_OptionTargetType2["TARGET_TYPE_ENUM_ENTRY"] = 7] = "TARGET_TYPE_ENUM_ENTRY";
    FieldOptions_OptionTargetType2[FieldOptions_OptionTargetType2["TARGET_TYPE_SERVICE"] = 8] = "TARGET_TYPE_SERVICE";
    FieldOptions_OptionTargetType2[FieldOptions_OptionTargetType2["TARGET_TYPE_METHOD"] = 9] = "TARGET_TYPE_METHOD";
  })(FieldOptions_OptionTargetType || (FieldOptions_OptionTargetType = {}));
  var MethodOptions_IdempotencyLevel;
  (function(MethodOptions_IdempotencyLevel2) {
    MethodOptions_IdempotencyLevel2[MethodOptions_IdempotencyLevel2["IDEMPOTENCY_UNKNOWN"] = 0] = "IDEMPOTENCY_UNKNOWN";
    MethodOptions_IdempotencyLevel2[MethodOptions_IdempotencyLevel2["NO_SIDE_EFFECTS"] = 1] = "NO_SIDE_EFFECTS";
    MethodOptions_IdempotencyLevel2[MethodOptions_IdempotencyLevel2["IDEMPOTENT"] = 2] = "IDEMPOTENT";
  })(MethodOptions_IdempotencyLevel || (MethodOptions_IdempotencyLevel = {}));
  var FeatureSet_VisibilityFeature_DefaultSymbolVisibility;
  (function(FeatureSet_VisibilityFeature_DefaultSymbolVisibility2) {
    FeatureSet_VisibilityFeature_DefaultSymbolVisibility2[FeatureSet_VisibilityFeature_DefaultSymbolVisibility2["DEFAULT_SYMBOL_VISIBILITY_UNKNOWN"] = 0] = "DEFAULT_SYMBOL_VISIBILITY_UNKNOWN";
    FeatureSet_VisibilityFeature_DefaultSymbolVisibility2[FeatureSet_VisibilityFeature_DefaultSymbolVisibility2["EXPORT_ALL"] = 1] = "EXPORT_ALL";
    FeatureSet_VisibilityFeature_DefaultSymbolVisibility2[FeatureSet_VisibilityFeature_DefaultSymbolVisibility2["EXPORT_TOP_LEVEL"] = 2] = "EXPORT_TOP_LEVEL";
    FeatureSet_VisibilityFeature_DefaultSymbolVisibility2[FeatureSet_VisibilityFeature_DefaultSymbolVisibility2["LOCAL_ALL"] = 3] = "LOCAL_ALL";
    FeatureSet_VisibilityFeature_DefaultSymbolVisibility2[FeatureSet_VisibilityFeature_DefaultSymbolVisibility2["STRICT"] = 4] = "STRICT";
  })(FeatureSet_VisibilityFeature_DefaultSymbolVisibility || (FeatureSet_VisibilityFeature_DefaultSymbolVisibility = {}));
  var FeatureSet_ProtoLimitsFeature_EnforceProtoLimits;
  (function(FeatureSet_ProtoLimitsFeature_EnforceProtoLimits2) {
    FeatureSet_ProtoLimitsFeature_EnforceProtoLimits2[FeatureSet_ProtoLimitsFeature_EnforceProtoLimits2["PROTO_LIMITS_UNKNOWN"] = 0] = "PROTO_LIMITS_UNKNOWN";
    FeatureSet_ProtoLimitsFeature_EnforceProtoLimits2[FeatureSet_ProtoLimitsFeature_EnforceProtoLimits2["LEGACY_NO_EXPLICIT_LIMITS"] = 1] = "LEGACY_NO_EXPLICIT_LIMITS";
    FeatureSet_ProtoLimitsFeature_EnforceProtoLimits2[FeatureSet_ProtoLimitsFeature_EnforceProtoLimits2["PROTO_LIMITS2026"] = 2] = "PROTO_LIMITS2026";
  })(FeatureSet_ProtoLimitsFeature_EnforceProtoLimits || (FeatureSet_ProtoLimitsFeature_EnforceProtoLimits = {}));
  var FeatureSet_FieldPresence;
  (function(FeatureSet_FieldPresence2) {
    FeatureSet_FieldPresence2[FeatureSet_FieldPresence2["FIELD_PRESENCE_UNKNOWN"] = 0] = "FIELD_PRESENCE_UNKNOWN";
    FeatureSet_FieldPresence2[FeatureSet_FieldPresence2["EXPLICIT"] = 1] = "EXPLICIT";
    FeatureSet_FieldPresence2[FeatureSet_FieldPresence2["IMPLICIT"] = 2] = "IMPLICIT";
    FeatureSet_FieldPresence2[FeatureSet_FieldPresence2["LEGACY_REQUIRED"] = 3] = "LEGACY_REQUIRED";
  })(FeatureSet_FieldPresence || (FeatureSet_FieldPresence = {}));
  var FeatureSet_EnumType;
  (function(FeatureSet_EnumType2) {
    FeatureSet_EnumType2[FeatureSet_EnumType2["ENUM_TYPE_UNKNOWN"] = 0] = "ENUM_TYPE_UNKNOWN";
    FeatureSet_EnumType2[FeatureSet_EnumType2["OPEN"] = 1] = "OPEN";
    FeatureSet_EnumType2[FeatureSet_EnumType2["CLOSED"] = 2] = "CLOSED";
  })(FeatureSet_EnumType || (FeatureSet_EnumType = {}));
  var FeatureSet_RepeatedFieldEncoding;
  (function(FeatureSet_RepeatedFieldEncoding2) {
    FeatureSet_RepeatedFieldEncoding2[FeatureSet_RepeatedFieldEncoding2["REPEATED_FIELD_ENCODING_UNKNOWN"] = 0] = "REPEATED_FIELD_ENCODING_UNKNOWN";
    FeatureSet_RepeatedFieldEncoding2[FeatureSet_RepeatedFieldEncoding2["PACKED"] = 1] = "PACKED";
    FeatureSet_RepeatedFieldEncoding2[FeatureSet_RepeatedFieldEncoding2["EXPANDED"] = 2] = "EXPANDED";
  })(FeatureSet_RepeatedFieldEncoding || (FeatureSet_RepeatedFieldEncoding = {}));
  var FeatureSet_Utf8Validation;
  (function(FeatureSet_Utf8Validation2) {
    FeatureSet_Utf8Validation2[FeatureSet_Utf8Validation2["UTF8_VALIDATION_UNKNOWN"] = 0] = "UTF8_VALIDATION_UNKNOWN";
    FeatureSet_Utf8Validation2[FeatureSet_Utf8Validation2["VERIFY"] = 2] = "VERIFY";
    FeatureSet_Utf8Validation2[FeatureSet_Utf8Validation2["NONE"] = 3] = "NONE";
  })(FeatureSet_Utf8Validation || (FeatureSet_Utf8Validation = {}));
  var FeatureSet_MessageEncoding;
  (function(FeatureSet_MessageEncoding2) {
    FeatureSet_MessageEncoding2[FeatureSet_MessageEncoding2["MESSAGE_ENCODING_UNKNOWN"] = 0] = "MESSAGE_ENCODING_UNKNOWN";
    FeatureSet_MessageEncoding2[FeatureSet_MessageEncoding2["LENGTH_PREFIXED"] = 1] = "LENGTH_PREFIXED";
    FeatureSet_MessageEncoding2[FeatureSet_MessageEncoding2["DELIMITED"] = 2] = "DELIMITED";
  })(FeatureSet_MessageEncoding || (FeatureSet_MessageEncoding = {}));
  var FeatureSet_JsonFormat;
  (function(FeatureSet_JsonFormat2) {
    FeatureSet_JsonFormat2[FeatureSet_JsonFormat2["JSON_FORMAT_UNKNOWN"] = 0] = "JSON_FORMAT_UNKNOWN";
    FeatureSet_JsonFormat2[FeatureSet_JsonFormat2["ALLOW"] = 1] = "ALLOW";
    FeatureSet_JsonFormat2[FeatureSet_JsonFormat2["LEGACY_BEST_EFFORT"] = 2] = "LEGACY_BEST_EFFORT";
  })(FeatureSet_JsonFormat || (FeatureSet_JsonFormat = {}));
  var FeatureSet_EnforceNamingStyle;
  (function(FeatureSet_EnforceNamingStyle2) {
    FeatureSet_EnforceNamingStyle2[FeatureSet_EnforceNamingStyle2["ENFORCE_NAMING_STYLE_UNKNOWN"] = 0] = "ENFORCE_NAMING_STYLE_UNKNOWN";
    FeatureSet_EnforceNamingStyle2[FeatureSet_EnforceNamingStyle2["STYLE2024"] = 1] = "STYLE2024";
    FeatureSet_EnforceNamingStyle2[FeatureSet_EnforceNamingStyle2["STYLE_LEGACY"] = 2] = "STYLE_LEGACY";
    FeatureSet_EnforceNamingStyle2[FeatureSet_EnforceNamingStyle2["STYLE2026"] = 3] = "STYLE2026";
  })(FeatureSet_EnforceNamingStyle || (FeatureSet_EnforceNamingStyle = {}));
  var GeneratedCodeInfo_Annotation_Semantic;
  (function(GeneratedCodeInfo_Annotation_Semantic2) {
    GeneratedCodeInfo_Annotation_Semantic2[GeneratedCodeInfo_Annotation_Semantic2["NONE"] = 0] = "NONE";
    GeneratedCodeInfo_Annotation_Semantic2[GeneratedCodeInfo_Annotation_Semantic2["SET"] = 1] = "SET";
    GeneratedCodeInfo_Annotation_Semantic2[GeneratedCodeInfo_Annotation_Semantic2["ALIAS"] = 2] = "ALIAS";
  })(GeneratedCodeInfo_Annotation_Semantic || (GeneratedCodeInfo_Annotation_Semantic = {}));
  var Edition;
  (function(Edition2) {
    Edition2[Edition2["EDITION_UNKNOWN"] = 0] = "EDITION_UNKNOWN";
    Edition2[Edition2["EDITION_LEGACY"] = 900] = "EDITION_LEGACY";
    Edition2[Edition2["EDITION_PROTO2"] = 998] = "EDITION_PROTO2";
    Edition2[Edition2["EDITION_PROTO3"] = 999] = "EDITION_PROTO3";
    Edition2[Edition2["EDITION_2023"] = 1e3] = "EDITION_2023";
    Edition2[Edition2["EDITION_2024"] = 1001] = "EDITION_2024";
    Edition2[Edition2["EDITION_2026"] = 1002] = "EDITION_2026";
    Edition2[Edition2["EDITION_UNSTABLE"] = 9999] = "EDITION_UNSTABLE";
    Edition2[Edition2["EDITION_1_TEST_ONLY"] = 1] = "EDITION_1_TEST_ONLY";
    Edition2[Edition2["EDITION_2_TEST_ONLY"] = 2] = "EDITION_2_TEST_ONLY";
    Edition2[Edition2["EDITION_99997_TEST_ONLY"] = 99997] = "EDITION_99997_TEST_ONLY";
    Edition2[Edition2["EDITION_99998_TEST_ONLY"] = 99998] = "EDITION_99998_TEST_ONLY";
    Edition2[Edition2["EDITION_99999_TEST_ONLY"] = 99999] = "EDITION_99999_TEST_ONLY";
    Edition2[Edition2["EDITION_MAX"] = 2147483647] = "EDITION_MAX";
  })(Edition || (Edition = {}));
  var SymbolVisibility;
  (function(SymbolVisibility2) {
    SymbolVisibility2[SymbolVisibility2["VISIBILITY_UNSET"] = 0] = "VISIBILITY_UNSET";
    SymbolVisibility2[SymbolVisibility2["VISIBILITY_LOCAL"] = 1] = "VISIBILITY_LOCAL";
    SymbolVisibility2[SymbolVisibility2["VISIBILITY_EXPORT"] = 2] = "VISIBILITY_EXPORT";
  })(SymbolVisibility || (SymbolVisibility = {}));

  // node_modules/@bufbuild/protobuf/dist/esm/from-binary.js
  function makeReadContext(options) {
    return Object.assign(Object.assign({ readUnknownFields: true, recursionLimit: 100 }, options), { depth: 0 });
  }
  function fromBinary(schema, bytes, options) {
    const message = create(schema);
    compiledReader(schema).read(message, new BinaryReader(bytes), makeReadContext(options), bytes.byteLength);
    return message;
  }
  var compiledReaders = /* @__PURE__ */ new WeakMap();
  function compiledReader(desc) {
    let compiled = compiledReaders.get(desc);
    if (compiled === void 0) {
      compiled = compileMessage(desc);
    }
    return compiled;
  }
  function compileMessage(desc) {
    const descString = String(desc);
    const fieldReaders = /* @__PURE__ */ new Map();
    const compiled = {
      read: compileMessageReader(descString, fieldReaders),
      readGroup: compileGroupReader(descString, fieldReaders)
    };
    compiledReaders.set(desc, compiled);
    for (const field of desc.fields) {
      fieldReaders.set(field.number, compileFieldReader(field));
    }
    return compiled;
  }
  function compileMessageReader(descString, fieldReaders) {
    return (message, reader, ctx, length) => {
      var _a2;
      if (++ctx.depth > ctx.recursionLimit) {
        throw new Error(`cannot decode ${descString} from binary: maximum recursion depth of ${ctx.recursionLimit} reached`);
      }
      const end = reader.pos + length;
      const unknownFields = (_a2 = message.$unknown) !== null && _a2 !== void 0 ? _a2 : [];
      while (reader.pos < end) {
        const [fieldNo, wireType] = reader.tag();
        const fieldReader = fieldReaders.get(fieldNo);
        if (fieldReader === void 0) {
          const data = reader.skip(wireType, fieldNo, ctx.recursionLimit - ctx.depth);
          if (ctx.readUnknownFields) {
            unknownFields.push({ no: fieldNo, wireType, data });
          }
          continue;
        }
        fieldReader(message, reader, ctx, wireType);
      }
      if (unknownFields.length > 0) {
        message.$unknown = unknownFields;
      }
      ctx.depth--;
    };
  }
  function compileGroupReader(descString, fieldReaders) {
    return (message, reader, ctx, fieldNo) => {
      var _a2;
      if (++ctx.depth > ctx.recursionLimit) {
        throw new Error(`cannot decode ${descString} from binary: maximum recursion depth of ${ctx.recursionLimit} reached`);
      }
      let recordFieldNo;
      let wireType;
      const unknownFields = (_a2 = message.$unknown) !== null && _a2 !== void 0 ? _a2 : [];
      while (reader.pos < reader.len) {
        [recordFieldNo, wireType] = reader.tag();
        if (wireType == WireType.EndGroup) {
          break;
        }
        const fieldReader = fieldReaders.get(recordFieldNo);
        if (fieldReader === void 0) {
          const data = reader.skip(wireType, recordFieldNo, ctx.recursionLimit - ctx.depth);
          if (ctx.readUnknownFields) {
            unknownFields.push({ no: recordFieldNo, wireType, data });
          }
          continue;
        }
        fieldReader(message, reader, ctx, wireType);
      }
      if (wireType != WireType.EndGroup || recordFieldNo !== fieldNo) {
        throw new Error("invalid end group tag");
      }
      if (unknownFields.length > 0) {
        message.$unknown = unknownFields;
      }
      ctx.depth--;
    };
  }
  function compileFieldReader(field) {
    switch (field.fieldKind) {
      case "scalar":
        return compileScalarFieldReader(field);
      case "enum":
        return compileEnumFieldReader(field);
      case "message":
        return compileMessageFieldReader(field);
      case "list":
        return compileListFieldReader(field);
      case "map":
        return compileMapFieldReader(field);
    }
  }
  function compileScalarFieldReader(field) {
    const readScalar = compileScalarReader(field.scalar, field.utf8Validation, field.longAsString);
    const localName = field.localName;
    if (field.oneof) {
      const oneofLocalName = field.oneof.localName;
      return (message, reader) => {
        message[oneofLocalName] = {
          case: localName,
          value: readScalar(reader)
        };
      };
    }
    return (message, reader) => {
      message[localName] = readScalar(reader);
    };
  }
  function compileEnumFieldReader(field) {
    var _a2;
    const localName = field.localName;
    const oneofLocalName = (_a2 = field.oneof) === null || _a2 === void 0 ? void 0 : _a2.localName;
    if (field.enum.open) {
      if (oneofLocalName !== void 0) {
        return (message, reader) => {
          message[oneofLocalName] = { case: localName, value: reader.int32() };
        };
      }
      return (message, reader) => {
        message[localName] = reader.int32();
      };
    }
    const values = field.enum.values;
    const fieldNo = field.number;
    return (message, reader, ctx, wireType) => {
      var _a3;
      const val = reader.int32();
      if (values.some((v) => v.number === val)) {
        if (oneofLocalName !== void 0) {
          message[oneofLocalName] = { case: localName, value: val };
        } else {
          message[localName] = val;
        }
      } else if (ctx.readUnknownFields) {
        const bytes = [];
        varint32write(val, bytes);
        const unknownFields = (_a3 = message.$unknown) !== null && _a3 !== void 0 ? _a3 : [];
        unknownFields.push({
          no: fieldNo,
          wireType,
          data: new Uint8Array(bytes)
        });
        message.$unknown = unknownFields;
      }
    };
  }
  function compileMessageFieldReader(field) {
    const localName = field.localName;
    const { toMessage, toLocal } = localMessageMapper(field);
    const readChild = compileChildReader(field);
    if (field.oneof) {
      const oneofLocalName = field.oneof.localName;
      return (message, reader, ctx) => {
        const oneof = message[oneofLocalName];
        const child = toMessage(oneof.case === localName ? oneof.value : void 0);
        readChild(child, reader, ctx);
        message[oneofLocalName] = { case: localName, value: toLocal(child) };
      };
    }
    return (message, reader, ctx) => {
      const child = toMessage(message[localName]);
      readChild(child, reader, ctx);
      message[localName] = toLocal(child);
    };
  }
  function compileChildReader(field) {
    const compiledChild = compiledReader(field.message);
    if (field.delimitedEncoding) {
      const fieldNo = field.number;
      return (child, reader, ctx) => compiledChild.readGroup(child, reader, ctx, fieldNo);
    }
    return (child, reader, ctx) => compiledChild.read(child, reader, ctx, reader.uint32());
  }
  function compileListFieldReader(field) {
    const localName = field.localName;
    if (field.listKind == "message") {
      const { toMessage, toLocal } = localMessageMapper(field);
      const readChild = compileChildReader(field);
      return (message, reader, ctx) => {
        const child = toMessage(void 0);
        readChild(child, reader, ctx);
        message[localName].push(toLocal(child));
      };
    }
    const scalarType = field.listKind == "enum" ? ScalarType.INT32 : field.scalar;
    const longAsString = field.listKind == "scalar" ? field.longAsString : false;
    const readScalar = compileScalarReader(scalarType, field.utf8Validation, longAsString);
    const packedPossible = scalarType != ScalarType.STRING && scalarType != ScalarType.BYTES;
    return (message, reader, ctx, wireType) => {
      const items = message[localName];
      if (wireType == WireType.LengthDelimited && packedPossible) {
        const end = reader.uint32() + reader.pos;
        while (reader.pos < end) {
          items.push(readScalar(reader));
        }
      } else {
        items.push(readScalar(reader));
      }
    };
  }
  function compileMapFieldReader(field) {
    const localName = field.localName;
    const readKey = compileScalarReader(field.mapKey, field.utf8Validation, false);
    const keyZero = scalarZeroValue(field.mapKey, false);
    let readValue;
    let valueDefault;
    switch (field.mapKind) {
      case "scalar": {
        const scalar = field.scalar;
        const readScalar = compileScalarReader(scalar, field.utf8Validation, false);
        readValue = (reader) => readScalar(reader);
        if (scalar == ScalarType.BYTES) {
          valueDefault = () => new Uint8Array(0);
        } else {
          const zero = scalarZeroValue(scalar, false);
          valueDefault = () => zero;
        }
        break;
      }
      case "enum": {
        const zero = field.enum.values[0].number;
        readValue = (reader) => reader.int32();
        valueDefault = () => zero;
        break;
      }
      case "message": {
        const { toMessage, toLocal } = localMessageMapper(field);
        const readChild = compiledReader(field.message).read;
        readValue = (reader, ctx, existing) => {
          const child = toMessage(existing);
          readChild(child, reader, ctx, reader.uint32());
          return toLocal(child);
        };
        valueDefault = () => toLocal(toMessage(void 0));
        break;
      }
    }
    return (message, reader, ctx) => {
      const record = message[localName];
      let key;
      let val;
      const len = reader.uint32();
      const end = reader.pos + len;
      while (reader.pos < end) {
        const [fieldNo, wireType] = reader.tag();
        switch (fieldNo) {
          case 1:
            key = readKey(reader);
            break;
          case 2:
            val = readValue(reader, ctx, val);
            break;
          default:
            reader.skip(wireType, fieldNo, ctx.recursionLimit - ctx.depth);
        }
      }
      if (key === void 0) {
        key = keyZero;
      }
      if (val === void 0) {
        val = valueDefault();
      }
      setOwn(record, key, val);
    };
  }
  function compileScalarReader(type, utf8Validation, longAsString) {
    switch (type) {
      case ScalarType.STRING:
        return (reader) => reader.string(utf8Validation);
      case ScalarType.BOOL:
        return (reader) => reader.bool();
      case ScalarType.DOUBLE:
        return (reader) => reader.double();
      case ScalarType.FLOAT:
        return (reader) => reader.float();
      case ScalarType.INT32:
        return (reader) => reader.int32();
      case ScalarType.INT64:
        if (longAsString) {
          return (reader) => String(reader.int64());
        }
        return (reader) => reader.int64();
      case ScalarType.UINT64:
        if (longAsString) {
          return (reader) => String(reader.uint64());
        }
        return (reader) => reader.uint64();
      case ScalarType.FIXED64:
        if (longAsString) {
          return (reader) => String(reader.fixed64());
        }
        return (reader) => reader.fixed64();
      case ScalarType.BYTES:
        return (reader) => reader.bytes();
      case ScalarType.FIXED32:
        return (reader) => reader.fixed32();
      case ScalarType.SFIXED32:
        return (reader) => reader.sfixed32();
      case ScalarType.SFIXED64:
        if (longAsString) {
          return (reader) => String(reader.sfixed64());
        }
        return (reader) => reader.sfixed64();
      case ScalarType.SINT64:
        if (longAsString) {
          return (reader) => String(reader.sint64());
        }
        return (reader) => reader.sint64();
      case ScalarType.UINT32:
        return (reader) => reader.uint32();
      case ScalarType.SINT32:
        return (reader) => reader.sint32();
    }
  }

  // node_modules/@bufbuild/protobuf/dist/esm/codegenv2/file.js
  function fileDesc(b64, imports) {
    var _a2;
    const root2 = fromBinary(FileDescriptorProtoSchema, base64Decode(b64));
    root2.messageType.forEach(restoreJsonNames);
    root2.dependency = (_a2 = imports === null || imports === void 0 ? void 0 : imports.map((f) => f.proto.name)) !== null && _a2 !== void 0 ? _a2 : [];
    const reg = createEmbeddedFileRegistry(root2, (protoFileName) => imports === null || imports === void 0 ? void 0 : imports.find((f) => f.proto.name === protoFileName));
    return reg.getFile(root2.name);
  }

  // node_modules/@bufbuild/protobuf/dist/esm/to-binary.js
  var IMPLICIT3 = 2;
  var LEGACY_REQUIRED2 = 3;
  var writeDefaults = {
    writeUnknownFields: true
  };
  function makeWriteOptions(options) {
    return options ? Object.assign(Object.assign({}, writeDefaults), options) : writeDefaults;
  }
  function toBinary(schema, message, options) {
    const writer = new BinaryWriter();
    compiledWriter(schema)(writer, makeWriteOptions(options), message);
    return writer.finish();
  }
  var compiledWriters = /* @__PURE__ */ new WeakMap();
  function compiledWriter(desc) {
    let compiled = compiledWriters.get(desc);
    if (compiled === void 0) {
      compiled = compileMessage2(desc);
    }
    return compiled;
  }
  function compileMessage2(desc) {
    const typeName = desc.typeName;
    const sortedFields = desc.fields.concat().sort((a, b) => a.number - b.number);
    const foreignField = sortedFields[0];
    const fieldWriters = [];
    const compiled = (writer, opts, message) => {
      if (message.$typeName !== typeName && foreignField !== void 0) {
        throw new FieldError(foreignField, `cannot use ${foreignField} with message ${message.$typeName}`, "ForeignFieldError");
      }
      for (let i2 = 0; i2 < fieldWriters.length; i2++) {
        fieldWriters[i2](writer, opts, message);
      }
      const unknown = message.$unknown;
      if (unknown !== void 0 && opts.writeUnknownFields) {
        for (let i2 = 0; i2 < unknown.length; i2++) {
          const { no, wireType, data } = unknown[i2];
          writer.tag(no, wireType).raw(data);
        }
      }
    };
    compiledWriters.set(desc, compiled);
    for (const field of sortedFields) {
      fieldWriters.push(compileField(field));
    }
    return compiled;
  }
  function compileField(field) {
    switch (field.fieldKind) {
      case "message":
      case "scalar":
      case "enum":
        return compileSingularField(field);
      case "list":
        return compileListField(field);
      case "map":
        return compileMapField(field);
    }
  }
  function compileSingularField(field) {
    const writeValue = compileSingularValue(field);
    const localName = field.localName;
    if (field.oneof) {
      const oneofLocalName = field.oneof.localName;
      return (writer, opts, message) => {
        const oneof = message[oneofLocalName];
        if (oneof.case === localName) {
          writeValue(writer, opts, oneof.value);
        }
      };
    }
    if (field.presence != IMPLICIT3) {
      const requiredError = field.presence == LEGACY_REQUIRED2 ? `cannot encode ${field} to binary: required field not set` : void 0;
      return (writer, opts, message) => {
        const value = message[localName];
        if (value !== void 0 && Object.prototype.hasOwnProperty.call(message, localName)) {
          writeValue(writer, opts, value);
        } else if (requiredError !== void 0) {
          throw new Error(requiredError);
        }
      };
    }
    if (field.fieldKind == "enum") {
      const zero = field.enum.values[0].number;
      return (writer, opts, message) => {
        const value = message[localName];
        if (value !== zero) {
          writeValue(writer, opts, value);
        }
      };
    }
    switch (field.scalar) {
      case ScalarType.BOOL:
        return (writer, opts, message) => {
          const value = message[localName];
          if (value !== false) {
            writeValue(writer, opts, value);
          }
        };
      case ScalarType.STRING:
        return (writer, opts, message) => {
          const value = message[localName];
          if (value !== "") {
            writeValue(writer, opts, value);
          }
        };
      case ScalarType.BYTES:
        return (writer, opts, message) => {
          const value = message[localName];
          if (!(value instanceof Uint8Array) || value.byteLength > 0) {
            writeValue(writer, opts, value);
          }
        };
      case ScalarType.DOUBLE:
      case ScalarType.FLOAT:
        return (writer, opts, message) => {
          const value = message[localName];
          if (!Object.is(value, 0)) {
            writeValue(writer, opts, value);
          }
        };
      default:
        return (writer, opts, message) => {
          const value = message[localName];
          if (value != 0) {
            writeValue(writer, opts, value);
          }
        };
    }
  }
  function compileSingularValue(field) {
    switch (field.fieldKind) {
      case "message": {
        const { toMessage } = localMessageMapper(field);
        const writeChild = compileChildWriter(field);
        return (writer, opts, value) => {
          writeChild(writer, opts, toMessage(value));
        };
      }
      case "scalar":
      case "enum": {
        const scalarType = field.fieldKind == "enum" ? ScalarType.INT32 : field.scalar;
        const fieldNo = field.number;
        const wireType = writeTypeOfScalar(scalarType);
        const writeScalar = compileScalarValue(scalarType, field.parent.typeName, field.name);
        return (writer, opts, value) => {
          writer.tag(fieldNo, wireType);
          writeScalar(writer, value);
        };
      }
    }
  }
  function compileListField(field) {
    const localName = field.localName;
    const fieldNo = field.number;
    switch (field.listKind) {
      case "message": {
        const { toMessage } = localMessageMapper(field);
        const writeChild = compileChildWriter(field);
        return (writer, opts, message) => {
          const items = message[localName];
          for (let i2 = 0; i2 < items.length; i2++) {
            writeChild(writer, opts, toMessage(items[i2]));
          }
        };
      }
      case "scalar":
      case "enum": {
        const scalarType = field.listKind == "enum" ? ScalarType.INT32 : field.scalar;
        const writeScalar = compileScalarValue(scalarType, field.parent.typeName, field.name);
        if (field.packed) {
          return (writer, opts, message) => {
            const items = message[localName];
            if (items.length == 0) {
              return;
            }
            writer.tag(fieldNo, WireType.LengthDelimited).fork();
            for (let i2 = 0; i2 < items.length; i2++) {
              writeScalar(writer, items[i2]);
            }
            writer.join();
          };
        }
        const wireType = writeTypeOfScalar(scalarType);
        return (writer, opts, message) => {
          const items = message[localName];
          for (let i2 = 0; i2 < items.length; i2++) {
            writer.tag(fieldNo, wireType);
            writeScalar(writer, items[i2]);
          }
        };
      }
    }
  }
  function compileMapField(field) {
    const localName = field.localName;
    const fieldNo = field.number;
    const writeKey = compileMapKey(field);
    if (field.mapKind == "message") {
      const { toMessage } = localMessageMapper(field);
      const writeMessage = compiledWriter(field.message);
      return (writer, opts, message) => {
        const record = message[localName];
        const keys = Object.keys(record);
        for (let i2 = 0; i2 < keys.length; i2++) {
          const key = keys[i2];
          writer.tag(fieldNo, WireType.LengthDelimited).fork();
          writeKey(writer, key);
          writer.tag(2, WireType.LengthDelimited).fork();
          writeMessage(writer, opts, toMessage(record[key]));
          writer.join();
          writer.join();
        }
      };
    }
    const scalarType = field.mapKind == "enum" ? ScalarType.INT32 : field.scalar;
    const valueWireType = writeTypeOfScalar(scalarType);
    const writeScalar = compileScalarValue(scalarType, field.parent.typeName, field.name);
    return (writer, opts, message) => {
      const record = message[localName];
      const keys = Object.keys(record);
      for (let i2 = 0; i2 < keys.length; i2++) {
        const key = keys[i2];
        writer.tag(fieldNo, WireType.LengthDelimited).fork();
        writeKey(writer, key);
        writer.tag(2, valueWireType);
        writeScalar(writer, record[key]);
        writer.join();
      }
    };
  }
  function compileMapKey(field) {
    const wireType = writeTypeOfScalar(field.mapKey);
    const writeScalar = compileScalarValue(field.mapKey, field.parent.typeName, field.name);
    const convertKey = compileMapKeyConverter(field.mapKey);
    return (writer, key) => {
      writer.tag(1, wireType);
      writeScalar(writer, convertKey(key));
    };
  }
  function compileMapKeyConverter(type) {
    switch (type) {
      case ScalarType.STRING:
        return (key) => key;
      case ScalarType.BOOL:
        return (key) => key === "true" ? true : key === "false" ? false : key;
      case ScalarType.UINT64:
      case ScalarType.FIXED64:
        return (key) => {
          try {
            return protoInt64.uParse(key);
          } catch (_a2) {
            return key;
          }
        };
      case ScalarType.INT64:
      case ScalarType.SFIXED64:
      case ScalarType.SINT64:
        return (key) => {
          try {
            return protoInt64.parse(key);
          } catch (_a2) {
            return key;
          }
        };
      default:
        return (key) => {
          const n = Number.parseInt(key);
          return Number.isFinite(n) ? n : key;
        };
    }
  }
  function compileScalarValue(type, messageName, fieldName) {
    const writeScalar = compileScalarWrite(type);
    return (writer, value) => {
      try {
        writeScalar(writer, value);
      } catch (e) {
        if (e instanceof Error) {
          throw new Error(`cannot encode field ${messageName}.${fieldName} to binary: ${e.message}`);
        }
        throw e;
      }
    };
  }
  function compileScalarWrite(type) {
    switch (type) {
      case ScalarType.STRING:
        return (writer, value) => writer.string(value);
      case ScalarType.BOOL:
        return (writer, value) => writer.bool(value);
      case ScalarType.DOUBLE:
        return (writer, value) => writer.double(value);
      case ScalarType.FLOAT:
        return (writer, value) => writer.float(value);
      case ScalarType.INT32:
        return (writer, value) => writer.int32(value);
      case ScalarType.INT64:
        return (writer, value) => writer.int64(value);
      case ScalarType.UINT64:
        return (writer, value) => writer.uint64(value);
      case ScalarType.FIXED64:
        return (writer, value) => writer.fixed64(value);
      case ScalarType.BYTES:
        return (writer, value) => writer.bytes(value);
      case ScalarType.FIXED32:
        return (writer, value) => writer.fixed32(value);
      case ScalarType.SFIXED32:
        return (writer, value) => writer.sfixed32(value);
      case ScalarType.SFIXED64:
        return (writer, value) => writer.sfixed64(value);
      case ScalarType.SINT64:
        return (writer, value) => writer.sint64(value);
      case ScalarType.UINT32:
        return (writer, value) => writer.uint32(value);
      case ScalarType.SINT32:
        return (writer, value) => writer.sint32(value);
    }
  }
  function compileChildWriter(field) {
    const fieldNo = field.number;
    const writeMessage = compiledWriter(field.message);
    if (field.delimitedEncoding) {
      return (writer, opts, child) => {
        writer.tag(fieldNo, WireType.StartGroup);
        writeMessage(writer, opts, child);
        writer.tag(fieldNo, WireType.EndGroup);
      };
    }
    return (writer, opts, child) => {
      writer.tag(fieldNo, WireType.LengthDelimited).fork();
      writeMessage(writer, opts, child);
      writer.join();
    };
  }
  function writeTypeOfScalar(type) {
    switch (type) {
      case ScalarType.BYTES:
      case ScalarType.STRING:
        return WireType.LengthDelimited;
      case ScalarType.DOUBLE:
      case ScalarType.FIXED64:
      case ScalarType.SFIXED64:
        return WireType.Bit64;
      case ScalarType.FIXED32:
      case ScalarType.SFIXED32:
      case ScalarType.FLOAT:
        return WireType.Bit32;
      default:
        return WireType.Varint;
    }
  }

  // node_modules/fflate/esm/browser.js
  var u8 = Uint8Array;
  var u16 = Uint16Array;
  var i32 = Int32Array;
  var fleb = new u8([
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    1,
    1,
    1,
    1,
    2,
    2,
    2,
    2,
    3,
    3,
    3,
    3,
    4,
    4,
    4,
    4,
    5,
    5,
    5,
    5,
    0,
    /* unused */
    0,
    0,
    /* impossible */
    0
  ]);
  var fdeb = new u8([
    0,
    0,
    0,
    0,
    1,
    1,
    2,
    2,
    3,
    3,
    4,
    4,
    5,
    5,
    6,
    6,
    7,
    7,
    8,
    8,
    9,
    9,
    10,
    10,
    11,
    11,
    12,
    12,
    13,
    13,
    /* unused */
    0,
    0
  ]);
  var clim = new u8([16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]);
  var freb = function(eb, start) {
    var b = new u16(31);
    for (var i2 = 0; i2 < 31; ++i2) {
      b[i2] = start += 1 << eb[i2 - 1];
    }
    var r = new i32(b[30]);
    for (var i2 = 1; i2 < 30; ++i2) {
      for (var j = b[i2]; j < b[i2 + 1]; ++j) {
        r[j] = j - b[i2] << 5 | i2;
      }
    }
    return { b, r };
  };
  var _a = freb(fleb, 2);
  var fl = _a.b;
  var revfl = _a.r;
  fl[28] = 258, revfl[258] = 28;
  var _b = freb(fdeb, 0);
  var fd = _b.b;
  var revfd = _b.r;
  var rev = new u16(32768);
  for (i = 0; i < 32768; ++i) {
    x = (i & 43690) >> 1 | (i & 21845) << 1;
    x = (x & 52428) >> 2 | (x & 13107) << 2;
    x = (x & 61680) >> 4 | (x & 3855) << 4;
    rev[i] = ((x & 65280) >> 8 | (x & 255) << 8) >> 1;
  }
  var x;
  var i;
  var hMap = (function(cd, mb, r) {
    var s = cd.length;
    var i2 = 0;
    var l = new u16(mb);
    for (; i2 < s; ++i2) {
      if (cd[i2])
        ++l[cd[i2] - 1];
    }
    var le = new u16(mb);
    for (i2 = 1; i2 < mb; ++i2) {
      le[i2] = le[i2 - 1] + l[i2 - 1] << 1;
    }
    var co;
    if (r) {
      co = new u16(1 << mb);
      var rvb = 15 - mb;
      for (i2 = 0; i2 < s; ++i2) {
        if (cd[i2]) {
          var sv = i2 << 4 | cd[i2];
          var r_1 = mb - cd[i2];
          var v = le[cd[i2] - 1]++ << r_1;
          for (var m = v | (1 << r_1) - 1; v <= m; ++v) {
            co[rev[v] >> rvb] = sv;
          }
        }
      }
    } else {
      co = new u16(s);
      for (i2 = 0; i2 < s; ++i2) {
        if (cd[i2]) {
          co[i2] = rev[le[cd[i2] - 1]++] >> 15 - cd[i2];
        }
      }
    }
    return co;
  });
  var flt = new u8(288);
  for (i = 0; i < 144; ++i)
    flt[i] = 8;
  var i;
  for (i = 144; i < 256; ++i)
    flt[i] = 9;
  var i;
  for (i = 256; i < 280; ++i)
    flt[i] = 7;
  var i;
  for (i = 280; i < 288; ++i)
    flt[i] = 8;
  var i;
  var fdt = new u8(32);
  for (i = 0; i < 32; ++i)
    fdt[i] = 5;
  var i;
  var flm = /* @__PURE__ */ hMap(flt, 9, 0);
  var fdm = /* @__PURE__ */ hMap(fdt, 5, 0);
  var shft = function(p) {
    return (p + 7) / 8 | 0;
  };
  var slc = function(v, s, e) {
    if (s == null || s < 0)
      s = 0;
    if (e == null || e > v.length)
      e = v.length;
    return new u8(v.subarray(s, e));
  };
  var wbits = function(d, p, v) {
    v <<= p & 7;
    var o = p / 8 | 0;
    d[o] |= v;
    d[o + 1] |= v >> 8;
  };
  var wbits16 = function(d, p, v) {
    v <<= p & 7;
    var o = p / 8 | 0;
    d[o] |= v;
    d[o + 1] |= v >> 8;
    d[o + 2] |= v >> 16;
  };
  var hTree = function(d, mb) {
    var t = [];
    for (var i2 = 0; i2 < d.length; ++i2) {
      if (d[i2])
        t.push({ s: i2, f: d[i2] });
    }
    var s = t.length;
    var t2 = t.slice();
    if (!s)
      return { t: et, l: 0 };
    if (s == 1) {
      var v = new u8(t[0].s + 1);
      v[t[0].s] = 1;
      return { t: v, l: 1 };
    }
    t.sort(function(a, b) {
      return a.f - b.f;
    });
    t.push({ s: -1, f: 25001 });
    var l = t[0], r = t[1], i0 = 0, i1 = 1, i22 = 2;
    t[0] = { s: -1, f: l.f + r.f, l, r };
    while (i1 != s - 1) {
      l = t[t[i0].f < t[i22].f ? i0++ : i22++];
      r = t[i0 != i1 && t[i0].f < t[i22].f ? i0++ : i22++];
      t[i1++] = { s: -1, f: l.f + r.f, l, r };
    }
    var maxSym = t2[0].s;
    for (var i2 = 1; i2 < s; ++i2) {
      if (t2[i2].s > maxSym)
        maxSym = t2[i2].s;
    }
    var tr = new u16(maxSym + 1);
    var mbt = ln(t[i1 - 1], tr, 0);
    if (mbt > mb) {
      var i2 = 0, dt = 0;
      var lft = mbt - mb, cst = 1 << lft;
      t2.sort(function(a, b) {
        return tr[b.s] - tr[a.s] || a.f - b.f;
      });
      for (; i2 < s; ++i2) {
        var i2_1 = t2[i2].s;
        if (tr[i2_1] > mb) {
          dt += cst - (1 << mbt - tr[i2_1]);
          tr[i2_1] = mb;
        } else
          break;
      }
      dt >>= lft;
      while (dt > 0) {
        var i2_2 = t2[i2].s;
        if (tr[i2_2] < mb)
          dt -= 1 << mb - tr[i2_2]++ - 1;
        else
          ++i2;
      }
      for (; i2 >= 0 && dt; --i2) {
        var i2_3 = t2[i2].s;
        if (tr[i2_3] == mb) {
          --tr[i2_3];
          ++dt;
        }
      }
      mbt = mb;
    }
    return { t: new u8(tr), l: mbt };
  };
  var ln = function(n, l, d) {
    return n.s == -1 ? Math.max(ln(n.l, l, d + 1), ln(n.r, l, d + 1)) : l[n.s] = d;
  };
  var lc = function(c) {
    var s = c.length;
    while (s && !c[--s])
      ;
    var cl = new u16(++s);
    var cli = 0, cln = c[0], cls = 1;
    var w = function(v) {
      cl[cli++] = v;
    };
    for (var i2 = 1; i2 <= s; ++i2) {
      if (c[i2] == cln && i2 != s)
        ++cls;
      else {
        if (!cln && cls > 2) {
          for (; cls > 138; cls -= 138)
            w(32754);
          if (cls > 2) {
            w(cls > 10 ? cls - 11 << 5 | 28690 : cls - 3 << 5 | 12305);
            cls = 0;
          }
        } else if (cls > 3) {
          w(cln), --cls;
          for (; cls > 6; cls -= 6)
            w(8304);
          if (cls > 2)
            w(cls - 3 << 5 | 8208), cls = 0;
        }
        while (cls--)
          w(cln);
        cls = 1;
        cln = c[i2];
      }
    }
    return { c: cl.subarray(0, cli), n: s };
  };
  var clen = function(cf, cl) {
    var l = 0;
    for (var i2 = 0; i2 < cl.length; ++i2)
      l += cf[i2] * cl[i2];
    return l;
  };
  var wfblk = function(out2, pos, dat) {
    var s = dat.length;
    var o = shft(pos + 2);
    out2[o] = s & 255;
    out2[o + 1] = s >> 8;
    out2[o + 2] = out2[o] ^ 255;
    out2[o + 3] = out2[o + 1] ^ 255;
    for (var i2 = 0; i2 < s; ++i2)
      out2[o + i2 + 4] = dat[i2];
    return (o + 4 + s) * 8;
  };
  var wblk = function(dat, out2, final, syms, lf, df, eb, li, bs, bl, p) {
    wbits(out2, p++, final);
    ++lf[256];
    var _a2 = hTree(lf, 15), dlt = _a2.t, mlb = _a2.l;
    var _b2 = hTree(df, 15), ddt = _b2.t, mdb = _b2.l;
    var _c = lc(dlt), lclt = _c.c, nlc = _c.n;
    var _d = lc(ddt), lcdt = _d.c, ndc = _d.n;
    var lcfreq = new u16(19);
    for (var i2 = 0; i2 < lclt.length; ++i2)
      ++lcfreq[lclt[i2] & 31];
    for (var i2 = 0; i2 < lcdt.length; ++i2)
      ++lcfreq[lcdt[i2] & 31];
    var _e = hTree(lcfreq, 7), lct = _e.t, mlcb = _e.l;
    var nlcc = 19;
    for (; nlcc > 4 && !lct[clim[nlcc - 1]]; --nlcc)
      ;
    var flen = bl + 5 << 3;
    var ftlen = clen(lf, flt) + clen(df, fdt) + eb;
    var dtlen = clen(lf, dlt) + clen(df, ddt) + eb + 14 + 3 * nlcc + clen(lcfreq, lct) + 2 * lcfreq[16] + 3 * lcfreq[17] + 7 * lcfreq[18];
    if (bs >= 0 && flen <= ftlen && flen <= dtlen)
      return wfblk(out2, p, dat.subarray(bs, bs + bl));
    var lm, ll, dm, dl;
    wbits(out2, p, 1 + (dtlen < ftlen)), p += 2;
    if (dtlen < ftlen) {
      lm = hMap(dlt, mlb, 0), ll = dlt, dm = hMap(ddt, mdb, 0), dl = ddt;
      var llm = hMap(lct, mlcb, 0);
      wbits(out2, p, nlc - 257);
      wbits(out2, p + 5, ndc - 1);
      wbits(out2, p + 10, nlcc - 4);
      p += 14;
      for (var i2 = 0; i2 < nlcc; ++i2)
        wbits(out2, p + 3 * i2, lct[clim[i2]]);
      p += 3 * nlcc;
      var lcts = [lclt, lcdt];
      for (var it = 0; it < 2; ++it) {
        var clct = lcts[it];
        for (var i2 = 0; i2 < clct.length; ++i2) {
          var len = clct[i2] & 31;
          wbits(out2, p, llm[len]), p += lct[len];
          if (len > 15)
            wbits(out2, p, clct[i2] >> 5 & 127), p += clct[i2] >> 12;
        }
      }
    } else {
      lm = flm, ll = flt, dm = fdm, dl = fdt;
    }
    for (var i2 = 0; i2 < li; ++i2) {
      var sym = syms[i2];
      if (sym > 255) {
        var len = sym >> 18 & 31;
        wbits16(out2, p, lm[len + 257]), p += ll[len + 257];
        if (len > 7)
          wbits(out2, p, sym >> 23 & 31), p += fleb[len];
        var dst = sym & 31;
        wbits16(out2, p, dm[dst]), p += dl[dst];
        if (dst > 3)
          wbits16(out2, p, sym >> 5 & 8191), p += fdeb[dst];
      } else {
        wbits16(out2, p, lm[sym]), p += ll[sym];
      }
    }
    wbits16(out2, p, lm[256]);
    return p + ll[256];
  };
  var deo = /* @__PURE__ */ new i32([65540, 131080, 131088, 131104, 262176, 1048704, 1048832, 2114560, 2117632]);
  var et = /* @__PURE__ */ new u8(0);
  var dflt = function(dat, lvl, plvl, pre, post, st) {
    var s = st.z || dat.length;
    var o = new u8(pre + s + 5 * (1 + Math.ceil(s / 7e3)) + post);
    var w = o.subarray(pre, o.length - post);
    var lst = st.l;
    var pos = (st.r || 0) & 7;
    if (lvl) {
      if (pos)
        w[0] = st.r >> 3;
      var opt = deo[lvl - 1];
      var n = opt >> 13, c = opt & 8191;
      var msk_1 = (1 << plvl) - 1;
      var prev = st.p || new u16(32768), head = st.h || new u16(msk_1 + 1);
      var bs1_1 = Math.ceil(plvl / 3), bs2_1 = 2 * bs1_1;
      var hsh = function(i3) {
        return (dat[i3] ^ dat[i3 + 1] << bs1_1 ^ dat[i3 + 2] << bs2_1) & msk_1;
      };
      var syms = new i32(25e3);
      var lf = new u16(288), df = new u16(32);
      var lc_1 = 0, eb = 0, i2 = st.i || 0, li = 0, wi = st.w || 0, bs = 0;
      for (; i2 + 2 < s; ++i2) {
        var hv = hsh(i2);
        var imod = i2 & 32767, pimod = head[hv];
        prev[imod] = pimod;
        head[hv] = imod;
        if (wi <= i2) {
          var rem = s - i2;
          if ((lc_1 > 7e3 || li > 24576) && (rem > 423 || !lst)) {
            pos = wblk(dat, w, 0, syms, lf, df, eb, li, bs, i2 - bs, pos);
            li = lc_1 = eb = 0, bs = i2;
            for (var j = 0; j < 286; ++j)
              lf[j] = 0;
            for (var j = 0; j < 30; ++j)
              df[j] = 0;
          }
          var l = 2, d = 0, ch_1 = c, dif = imod - pimod & 32767;
          if (rem > 2 && hv == hsh(i2 - dif)) {
            var maxn = Math.min(n, rem) - 1;
            var maxd = Math.min(32767, i2);
            var ml = Math.min(258, rem);
            while (dif <= maxd && --ch_1 && imod != pimod) {
              if (dat[i2 + l] == dat[i2 + l - dif]) {
                var nl = 0;
                for (; nl < ml && dat[i2 + nl] == dat[i2 + nl - dif]; ++nl)
                  ;
                if (nl > l) {
                  l = nl, d = dif;
                  if (nl > maxn)
                    break;
                  var mmd = Math.min(dif, nl - 2);
                  var md = 0;
                  for (var j = 0; j < mmd; ++j) {
                    var ti = i2 - dif + j & 32767;
                    var pti = prev[ti];
                    var cd = ti - pti & 32767;
                    if (cd > md)
                      md = cd, pimod = ti;
                  }
                }
              }
              imod = pimod, pimod = prev[imod];
              dif += imod - pimod & 32767;
            }
          }
          if (d) {
            syms[li++] = 268435456 | revfl[l] << 18 | revfd[d];
            var lin = revfl[l] & 31, din = revfd[d] & 31;
            eb += fleb[lin] + fdeb[din];
            ++lf[257 + lin];
            ++df[din];
            wi = i2 + l;
            ++lc_1;
          } else {
            syms[li++] = dat[i2];
            ++lf[dat[i2]];
          }
        }
      }
      for (i2 = Math.max(i2, wi); i2 < s; ++i2) {
        syms[li++] = dat[i2];
        ++lf[dat[i2]];
      }
      pos = wblk(dat, w, lst, syms, lf, df, eb, li, bs, i2 - bs, pos);
      if (!lst) {
        st.r = pos & 7 | w[pos / 8 | 0] << 3;
        pos -= 7;
        st.h = head, st.p = prev, st.i = i2, st.w = wi;
      }
    } else {
      for (var i2 = st.w || 0; i2 < s + lst; i2 += 65535) {
        var e = i2 + 65535;
        if (e >= s) {
          w[pos / 8 | 0] = lst;
          e = s;
        }
        pos = wfblk(w, pos + 1, dat.subarray(i2, e));
      }
      st.i = s;
    }
    return slc(o, 0, pre + shft(pos) + post);
  };
  var crct = /* @__PURE__ */ (function() {
    var t = new Int32Array(256);
    for (var i2 = 0; i2 < 256; ++i2) {
      var c = i2, k = 9;
      while (--k)
        c = (c & 1 && -306674912) ^ c >>> 1;
      t[i2] = c;
    }
    return t;
  })();
  var crc = function() {
    var c = -1;
    return {
      p: function(d) {
        var cr = c;
        for (var i2 = 0; i2 < d.length; ++i2)
          cr = crct[cr & 255 ^ d[i2]] ^ cr >>> 8;
        c = cr;
      },
      d: function() {
        return ~c;
      }
    };
  };
  var dopt = function(dat, opt, pre, post, st) {
    if (!st) {
      st = { l: 1 };
      if (opt.dictionary) {
        var dict = opt.dictionary.subarray(-32768);
        var newDat = new u8(dict.length + dat.length);
        newDat.set(dict);
        newDat.set(dat, dict.length);
        dat = newDat;
        st.w = dict.length;
      }
    }
    return dflt(dat, opt.level == null ? 6 : opt.level, opt.mem == null ? st.l ? Math.ceil(Math.max(8, Math.min(13, Math.log(dat.length))) * 1.5) : 20 : 12 + opt.mem, pre, post, st);
  };
  var wbytes = function(d, b, v) {
    for (; v; ++b)
      d[b] = v, v >>>= 8;
  };
  var gzh = function(c, o) {
    var fn = o.filename;
    c[0] = 31, c[1] = 139, c[2] = 8, c[8] = o.level < 2 ? 4 : o.level == 9 ? 2 : 0, c[9] = 3;
    if (o.mtime != 0)
      wbytes(c, 4, Math.floor(new Date(o.mtime || Date.now()) / 1e3));
    if (fn) {
      c[3] = 8;
      for (var i2 = 0; i2 <= fn.length; ++i2)
        c[i2 + 10] = fn.charCodeAt(i2);
    }
  };
  var gzhl = function(o) {
    return 10 + (o.filename ? o.filename.length + 1 : 0);
  };
  function gzipSync(data, opts) {
    if (!opts)
      opts = {};
    var c = crc(), l = data.length;
    c.p(data);
    var d = dopt(data, opts, gzhl(opts), 8), s = d.length;
    return gzh(d, opts), wbytes(d, s - 8, c.d()), wbytes(d, s - 4, l), d;
  }
  var td = typeof TextDecoder != "undefined" && /* @__PURE__ */ new TextDecoder();
  var tds = 0;
  try {
    td.decode(et, { stream: true });
    tds = 1;
  } catch (e) {
  }

  // src/lib/base64.ts
  var BASE64_CHUNK = 8192;
  function toBase64Url(bytes) {
    let binary = "";
    for (let i2 = 0; i2 < bytes.length; i2 += BASE64_CHUNK) {
      binary += String.fromCharCode(...bytes.subarray(i2, i2 + BASE64_CHUNK));
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  // src/lib/variantValidation.ts
  var MAX_RUNTIME_PIECE_TYPES = BOARD_MAX * BOARD_MAX;

  // src/lib/gcn_pb.ts
  var file_gcn = /* @__PURE__ */ fileDesc("CglnY24ucHJvdG8SEGdvb25jaGVzcy5nY24udjAivgIKC0djbkRvY3VtZW50Eg8KB3ZlcnNpb24YASABKA0SKAoEbWV0YRgCIAEoCzIaLmdvb25jaGVzcy5nY24udjAuTWV0YWRhdGESKgoHdmFyaWFudBgDIAEoCzIZLmdvb25jaGVzcy5nY24udjAuVmFyaWFudBImCgVzdGFydBgEIAEoCzIXLmdvb25jaGVzcy5nY24udjAuU3RhcnQSJQoFZm9ya3MYBSADKAsyFi5nb29uY2hlc3MuZ2NuLnYwLkZvcmsSKAoFbW92ZXMYBiADKAsyGS5nb29uY2hlc3MuZ2NuLnYwLkdjbk1vdmUSKAoGZW5kaW5nGAcgASgLMhguZ29vbmNoZXNzLmdjbi52MC5FbmRpbmcSJQoFbm90ZXMYCCADKAsyFi5nb29uY2hlc3MuZ2NuLnYwLk5vdGUiegoITWV0YWRhdGESDQoFZXZlbnQYASABKAkSKQoHcGxheWVycxgCIAMoCzIYLmdvb25jaGVzcy5nY24udjAuUGxheWVyEhIKCnN0YXJ0ZWRfYXQYAyABKAkSEAoIZW5kZWRfYXQYBCABKAkSDgoGc291cmNlGAUgASgJIiQKBlBsYXllchIMCgR0ZWFtGAEgASgJEgwKBG5hbWUYAiABKAki8wIKB1ZhcmlhbnQSDgoGc2NoZW1hGAEgASgNEgoKAmlkGAIgASgJEgwKBG5hbWUYAyABKAkSEwoLZGVzY3JpcHRpb24YBCABKAkSLAoFYm9hcmQYBSABKAsyHS5nb29uY2hlc3MuZ2NuLnYwLkJvYXJkQ29uZmlnEisKBXRlYW1zGAYgAygLMhwuZ29vbmNoZXNzLmdjbi52MC5UZWFtQ29uZmlnEjAKC3BpZWNlX3R5cGVzGAcgAygLMhsuZ29vbmNoZXNzLmdjbi52MC5QaWVjZVR5cGUSKwoFc2V0dXAYCCADKAsyHC5nb29uY2hlc3MuZ2NuLnYwLlNldHVwUGllY2USNgoOd2luX2NvbmRpdGlvbnMYCSADKAsyHi5nb29uY2hlc3MuZ2NuLnYwLldpbkNvbmRpdGlvbhINCgVydWxlcxgKIAMoCRIYCgtyYW5kb21fc2VlZBgLIAEoDUgAiAEBQg4KDF9yYW5kb21fc2VlZCJTCgtCb2FyZENvbmZpZxINCgV3aWR0aBgBIAEoDRIOCgZoZWlnaHQYAiABKA0SJQoFdGlsZXMYAyADKAsyFi5nb29uY2hlc3MuZ2NuLnYwLlRpbGUiTgoEVGlsZRIPCgd0ZXJyYWluGAEgASgJEioKBnRhcmdldBgCIAEoCzIVLmdvb25jaGVzcy5nY24udjAuVmVjSACIAQFCCQoHX3RhcmdldCIbCgNWZWMSCQoBeBgBIAEoERIJCgF5GAIgASgRIkYKClRlYW1Db25maWcSCgoCaWQYASABKAkSDAoEbmFtZRgCIAEoCRINCgVjb2xvchgDIAEoCRIPCgdmb3J3YXJkGAQgASgJIr8DCglQaWVjZVR5cGUSCgoCaWQYASABKAkSDAoEbmFtZRgCIAEoCRIMCgRpY29uGAMgASgJEg4KBnN5bWJvbBgEIAEoCRINCgV2YWx1ZRgFIAEoERIrCgRtb3ZlGAYgAygLMh0uZ29vbmNoZXNzLmdjbi52MC5Nb3ZlUGF0dGVybhIuCgdjYXB0dXJlGAcgAygLMh0uZ29vbmNoZXNzLmdjbi52MC5Nb3ZlUGF0dGVybhIrCgVmbGFncxgIIAEoCzIcLmdvb25jaGVzcy5nY24udjAuUGllY2VGbGFncxIpCgdlZmZlY3RzGAkgAygLMhguZ29vbmNoZXNzLmdjbi52MC5FZmZlY3QSLgoJcHJvbW90aW9uGAogASgLMhsuZ29vbmNoZXNzLmdjbi52MC5Qcm9tb3Rpb24SLAoDYXJ0GAsgAygLMh8uZ29vbmNoZXNzLmdjbi52MC5QaWVjZUFydExheWVyEg4KBmltYWdlcxgMIAMoCRISCgVsaXZlcxgNIAEoDUgAiAEBEhkKDHByZXNlbnRhdGlvbhgOIAEoCUgBiAEBQggKBl9saXZlc0IPCg1fcHJlc2VudGF0aW9uInsKC01vdmVQYXR0ZXJuEgoKAmlkGAEgASgJEgwKBGtpbmQYAiABKAkSJgoHdmVjdG9ycxgDIAMoCzIVLmdvb25jaGVzcy5nY24udjAuVmVjEhEKCW1heF9yYW5nZRgEIAEoDRIXCg9maXJzdF9tb3ZlX29ubHkYBSABKAgivQEKClBpZWNlRmxhZ3MSDAoEanVtcBgBIAEoCBIUCgxtdXN0X2NhcHR1cmUYAiABKAgSFAoMdW5jYXB0dXJhYmxlGAMgASgIEg0KBXJveWFsGAQgASgIEhIKCm1vdmVzX29uY2UYBSABKAgSDgoGbWlycm9yGAYgASgIEhIKCmVuX3Bhc3NhbnQYByABKAgSDAoEZGljZRgIIAEoCBIOCgZyYW5kb20YCSABKAgSEAoIcHJlZGF0b3IYCiABKAgimwEKBkVmZmVjdBIMCgRraW5kGAEgASgJEhMKBnJhZGl1cxgCIAEoDUgAiAEBEhoKDXBpZWNlX3R5cGVfaWQYAyABKAlIAYgBARIqCgZvZmZzZXQYBCABKAsyFS5nb29uY2hlc3MuZ2NuLnYwLlZlY0gCiAEBQgkKB19yYWRpdXNCEAoOX3BpZWNlX3R5cGVfaWRCCQoHX29mZnNldCIdCglQcm9tb3Rpb24SEAoIdHlwZV9pZHMYASADKAkiUgoNUGllY2VBcnRMYXllchINCgVzaGFwZRgBIAEoCRIJCgF4GAIgASgBEgkKAXkYAyABKAESDQoFc2NhbGUYBCABKAESDQoFY3Jvd24YBSABKAgiQQoKU2V0dXBQaWVjZRIPCgd0eXBlX2lkGAEgASgJEgwKBHRlYW0YAiABKAkSCQoBeBgDIAEoERIJCgF5GAQgASgRIk4KDFdpbkNvbmRpdGlvbhIKCgJpZBgBIAEoCRIMCgRraW5kGAIgASgJEhYKCXRocmVzaG9sZBgDIAEoEUgAiAEBQgwKCl90aHJlc2hvbGQilwEKBVN0YXJ0EgwKBGtpbmQYASABKAkSMQoFY2xvY2sYAiABKAsyHS5nb29uY2hlc3MuZ2NuLnYwLkNsb2NrQ29uZmlnSACIAQESNgoIcG9zaXRpb24YAyABKAsyHy5nb29uY2hlc3MuZ2NuLnYwLlBvc2l0aW9uU3RhcnRIAYgBAUIICgZfY2xvY2tCCwoJX3Bvc2l0aW9uIooGCg1Qb3NpdGlvblN0YXJ0EgwKBHR1cm4YASABKAkSLwoGcGllY2VzGAIgAygLMh8uZ29vbmNoZXNzLmdjbi52MC5Qb3NpdGlvblBpZWNlEjEKCGNhcHR1cmVkGAMgAygLMh8uZ29vbmNoZXNzLmdjbi52MC5DYXB0dXJlZFBpZWNlEikKBWhhbmRzGAQgAygLMhouZ29vbmNoZXNzLmdjbi52MC5UZWFtSGFuZBI7CgZzY29yZXMYBSADKAsyKy5nb29uY2hlc3MuZ2NuLnYwLlBvc2l0aW9uU3RhcnQuU2NvcmVzRW50cnkSOwoGY2hlY2tzGAYgAygLMisuZ29vbmNoZXNzLmdjbi52MC5Qb3NpdGlvblN0YXJ0LkNoZWNrc0VudHJ5EhgKC3JhbmRvbV9zZWVkGAcgASgNSACIAQESFgoJc3RhcnRfa2V5GAggASgJSAGIAQESTAoPcG9zaXRpb25fY291bnRzGAkgAygLMjMuZ29vbmNoZXNzLmdjbi52MC5Qb3NpdGlvblN0YXJ0LlBvc2l0aW9uQ291bnRzRW50cnkSNAoKcHJpb3JfbW92ZRgKIAEoCzIbLmdvb25jaGVzcy5nY24udjAuUHJpb3JNb3ZlSAKIAQESEgoKcGx5X29mZnNldBgLIAEoDRI2ChFleHRyYV9waWVjZV90eXBlcxgMIAMoCzIbLmdvb25jaGVzcy5nY24udjAuUGllY2VUeXBlEg4KBndpbm5lchgNIAEoCRIOCgZzdGF0dXMYDiABKAkaLQoLU2NvcmVzRW50cnkSCwoDa2V5GAEgASgJEg0KBXZhbHVlGAIgASgROgI4ARotCgtDaGVja3NFbnRyeRILCgNrZXkYASABKAkSDQoFdmFsdWUYAiABKA06AjgBGjUKE1Bvc2l0aW9uQ291bnRzRW50cnkSCwoDa2V5GAEgASgJEg0KBXZhbHVlGAIgASgNOgI4AUIOCgxfcmFuZG9tX3NlZWRCDAoKX3N0YXJ0X2tleUINCgtfcHJpb3JfbW92ZSKYAgoNUG9zaXRpb25QaWVjZRIKCgJpZBgBIAEoCRIPCgd0eXBlX2lkGAIgASgJEgwKBHRlYW0YAyABKAkSJQoGc3F1YXJlGAQgASgLMhUuZ29vbmNoZXNzLmdjbi52MC5WZWMSEQoJaGFzX21vdmVkGAUgASgIEhgKC29yaWVudGF0aW9uGAYgASgNSACIAQESEgoFbGl2ZXMYByABKA1IAYgBARIRCglzdGFnZ2VyZWQYCCABKAgSGQoRc3RhZ2dlcl9yZWNvdmVyZWQYCSABKAgSGgoNcHJvbW90ZWRfZnJvbRgKIAEoCUgCiAEBQg4KDF9vcmllbnRhdGlvbkIICgZfbGl2ZXNCEAoOX3Byb21vdGVkX2Zyb20iOgoNQ2FwdHVyZWRQaWVjZRIMCgR0ZWFtGAEgASgJEg8KB3R5cGVfaWQYAiABKAkSCgoCYnkYAyABKAkifwoIVGVhbUhhbmQSDAoEdGVhbRgBIAEoCRI2CgZwaWVjZXMYAiADKAsyJi5nb29uY2hlc3MuZ2NuLnYwLlRlYW1IYW5kLlBpZWNlc0VudHJ5Gi0KC1BpZWNlc0VudHJ5EgsKA2tleRgBIAEoCRINCgV2YWx1ZRgCIAEoDToCOAEiyAEKCVByaW9yTW92ZRIQCghwaWVjZV9pZBgBIAEoCRIoCgRmcm9tGAIgASgLMhUuZ29vbmNoZXNzLmdjbi52MC5WZWNIAIgBARImCgJ0bxgDIAEoCzIVLmdvb25jaGVzcy5nY24udjAuVmVjSAGIAQESLAoIZmluYWxfdG8YBCABKAsyFS5nb29uY2hlc3MuZ2NuLnYwLlZlY0gCiAEBEgwKBHBhc3MYBSABKAhCBwoFX2Zyb21CBQoDX3RvQgsKCV9maW5hbF90byJJCgtDbG9ja0NvbmZpZxISCgppbml0aWFsX21zGAEgASgEEhQKDGluY3JlbWVudF9tcxgCIAEoBBIQCghkZWxheV9tcxgDIAEoBCJHCgRGb3JrEgoKAmlkGAEgASgNEhMKBnBhcmVudBgCIAEoDUgAiAEBEhMKC2FmdGVyX2luZGV4GAMgASgRQgkKB19wYXJlbnQinAMKB0djbk1vdmUSDQoFaW5kZXgYASABKA0SDAoEZm9yaxgCIAEoDRIMCgRwYXNzGAMgASgIEiMKBGZyb20YBCABKAsyFS5nb29uY2hlc3MuZ2NuLnYwLlZlYxIhCgJ0bxgFIAEoCzIVLmdvb25jaGVzcy5nY24udjAuVmVjEicKCGZpbmFsX3RvGAYgASgLMhUuZ29vbmNoZXNzLmdjbi52MC5WZWMSJAoEZHJvcBgHIAEoCzIWLmdvb25jaGVzcy5nY24udjAuRHJvcBIeChFwcm9tb3Rpb25fdHlwZV9pZBgIIAEoCUgAiAEBEhEKBHJvbGwYCSABKA1IAYgBARIqCgVjbG9jaxgKIAEoCzIbLmdvb25jaGVzcy5nY24udjAuTW92ZUNsb2NrEioKBXRyYWNlGAsgASgLMhsuZ29vbmNoZXNzLmdjbi52MC5Nb3ZlVHJhY2USJQoFbm90ZXMYDCADKAsyFi5nb29uY2hlc3MuZ2NuLnYwLk5vdGVCFAoSX3Byb21vdGlvbl90eXBlX2lkQgcKBV9yb2xsIhcKBERyb3ASDwoHdHlwZV9pZBgBIAEoCSKFAQoJTW92ZUNsb2NrEhcKCmVsYXBzZWRfbXMYASABKARIAIgBARIZCgxyZW1haW5pbmdfbXMYAiABKARIAYgBARIWCglwbGF5ZWRfYXQYAyABKAlIAogBAUINCgtfZWxhcHNlZF9tc0IPCg1fcmVtYWluaW5nX21zQgwKCl9wbGF5ZWRfYXQi9wIKCU1vdmVUcmFjZRIQCgNzYW4YASABKAlIAIgBARIsCgZldmVudHMYAiADKAsyHC5nb29uY2hlc3MuZ2NuLnYwLlRyYWNlRXZlbnQSHwoScmFuZG9tX3NlZWRfYmVmb3JlGAMgASgNSAGIAQESHgoRcmFuZG9tX3NlZWRfYWZ0ZXIYBCABKA1IAogBARJOChJvcmllbnRhdGlvbnNfYWZ0ZXIYBSADKAsyMi5nb29uY2hlc3MuZ2NuLnYwLk1vdmVUcmFjZS5PcmllbnRhdGlvbnNBZnRlckVudHJ5EhkKDHBvc2l0aW9uX2tleRgGIAEoCUgDiAEBGjgKFk9yaWVudGF0aW9uc0FmdGVyRW50cnkSCwoDa2V5GAEgASgJEg0KBXZhbHVlGAIgASgNOgI4AUIGCgRfc2FuQhUKE19yYW5kb21fc2VlZF9iZWZvcmVCFAoSX3JhbmRvbV9zZWVkX2FmdGVyQg8KDV9wb3NpdGlvbl9rZXki9QIKClRyYWNlRXZlbnQSDAoEa2luZBgBIAEoCRImCgJ0bxgCIAEoCzIVLmdvb25jaGVzcy5nY24udjAuVmVjSACIAQESLAoIZmluYWxfdG8YAyABKAsyFS5nb29uY2hlc3MuZ2NuLnYwLlZlY0gBiAEBEhMKBnJhZGl1cxgEIAEoDUgCiAEBEiYKB3ZpY3RpbXMYBSADKAsyFS5nb29uY2hlc3MuZ2NuLnYwLlZlYxIeChFwcm9tb3Rpb25fdHlwZV9pZBgGIAEoCUgDiAEBEi8KC2NhcHR1cmVkX2F0GAcgASgLMhUuZ29vbmNoZXNzLmdjbi52MC5WZWNIBIgBARIcCg9zcGF3bmVkX3R5cGVfaWQYCCABKAlIBYgBAUIFCgNfdG9CCwoJX2ZpbmFsX3RvQgkKB19yYWRpdXNCFAoSX3Byb21vdGlvbl90eXBlX2lkQg4KDF9jYXB0dXJlZF9hdEISChBfc3Bhd25lZF90eXBlX2lkIjQKBE5vdGUSEwoGYXV0aG9yGAEgASgJSACIAQESDAoEdGV4dBgCIAEoCUIJCgdfYXV0aG9yIqwCCgZFbmRpbmcSDgoGd2lubmVyGAEgASgJEg4KBnN0YXR1cxgCIAEoCRITCgZyZWFzb24YAyABKAlIAIgBARJDCg5yYXRpbmdfY2hhbmdlcxgEIAMoCzIrLmdvb25jaGVzcy5nY24udjAuRW5kaW5nLlJhdGluZ0NoYW5nZXNFbnRyeRI3CghjbG9ja19tcxgFIAMoCzIlLmdvb25jaGVzcy5nY24udjAuRW5kaW5nLkNsb2NrTXNFbnRyeRo0ChJSYXRpbmdDaGFuZ2VzRW50cnkSCwoDa2V5GAEgASgJEg0KBXZhbHVlGAIgASgROgI4ARouCgxDbG9ja01zRW50cnkSCwoDa2V5GAEgASgJEg0KBXZhbHVlGAIgASgEOgI4AUIJCgdfcmVhc29uYgZwcm90bzM");
  var GcnDocumentSchema = /* @__PURE__ */ messageDesc(file_gcn, 0);
  var MetadataSchema = /* @__PURE__ */ messageDesc(file_gcn, 1);
  var PlayerSchema = /* @__PURE__ */ messageDesc(file_gcn, 2);
  var VariantSchema = /* @__PURE__ */ messageDesc(file_gcn, 3);
  var BoardConfigSchema = /* @__PURE__ */ messageDesc(file_gcn, 4);
  var TileSchema = /* @__PURE__ */ messageDesc(file_gcn, 5);
  var VecSchema = /* @__PURE__ */ messageDesc(file_gcn, 6);
  var TeamConfigSchema = /* @__PURE__ */ messageDesc(file_gcn, 7);
  var PieceTypeSchema = /* @__PURE__ */ messageDesc(file_gcn, 8);
  var MovePatternSchema = /* @__PURE__ */ messageDesc(file_gcn, 9);
  var PieceFlagsSchema = /* @__PURE__ */ messageDesc(file_gcn, 10);
  var EffectSchema = /* @__PURE__ */ messageDesc(file_gcn, 11);
  var PromotionSchema = /* @__PURE__ */ messageDesc(file_gcn, 12);
  var PieceArtLayerSchema = /* @__PURE__ */ messageDesc(file_gcn, 13);
  var SetupPieceSchema = /* @__PURE__ */ messageDesc(file_gcn, 14);
  var WinConditionSchema = /* @__PURE__ */ messageDesc(file_gcn, 15);
  var StartSchema = /* @__PURE__ */ messageDesc(file_gcn, 16);
  var PositionStartSchema = /* @__PURE__ */ messageDesc(file_gcn, 17);
  var PositionPieceSchema = /* @__PURE__ */ messageDesc(file_gcn, 18);
  var CapturedPieceSchema = /* @__PURE__ */ messageDesc(file_gcn, 19);
  var TeamHandSchema = /* @__PURE__ */ messageDesc(file_gcn, 20);
  var PriorMoveSchema = /* @__PURE__ */ messageDesc(file_gcn, 21);
  var ClockConfigSchema = /* @__PURE__ */ messageDesc(file_gcn, 22);
  var GcnMoveSchema = /* @__PURE__ */ messageDesc(file_gcn, 24);
  var DropSchema = /* @__PURE__ */ messageDesc(file_gcn, 25);
  var MoveClockSchema = /* @__PURE__ */ messageDesc(file_gcn, 26);
  var MoveTraceSchema = /* @__PURE__ */ messageDesc(file_gcn, 27);
  var TraceEventSchema = /* @__PURE__ */ messageDesc(file_gcn, 28);
  var NoteSchema = /* @__PURE__ */ messageDesc(file_gcn, 29);
  var EndingSchema = /* @__PURE__ */ messageDesc(file_gcn, 30);

  // src/lib/gcn.ts
  var GCN_VERSION = 0;
  var GCN_PREFIX = "gcn0.";
  var vecToPb = (v) => create(VecSchema, { x: v.x, y: v.y });
  var uint64 = (value) => BigInt(Math.max(0, Math.trunc(value)));
  function variantToPb(variant) {
    const tiles = variant.board.tiles.flatMap(
      (row) => row.map(
        (tile) => create(TileSchema, {
          terrain: tile.terrain,
          target: tile.target ? vecToPb(tile.target) : void 0
        })
      )
    );
    return create(VariantSchema, {
      schema: variant.schema,
      id: variant.id,
      name: variant.name,
      description: variant.description,
      board: create(BoardConfigSchema, {
        width: variant.board.width,
        height: variant.board.height,
        tiles
      }),
      teams: variant.teams.map((team) => create(TeamConfigSchema, { ...team })),
      pieceTypes: variant.pieceTypes.map((piece) => pieceToPb(piece)),
      setup: variant.setup.map((piece) => create(SetupPieceSchema, { ...piece })),
      winConditions: variant.winConditions.map(
        (condition) => create(WinConditionSchema, {
          id: condition.id,
          kind: condition.kind,
          threshold: condition.threshold
        })
      ),
      rules: [...variant.rules ?? []],
      randomSeed: variant.randomSeed
    });
  }
  function pieceToPb(piece) {
    return create(PieceTypeSchema, {
      id: piece.id,
      name: piece.name,
      icon: piece.icon,
      symbol: piece.symbol,
      value: piece.value,
      move: piece.move.map(
        (pattern) => create(MovePatternSchema, {
          id: pattern.id,
          kind: pattern.kind,
          vectors: pattern.vectors.map(vecToPb),
          maxRange: pattern.maxRange,
          firstMoveOnly: pattern.firstMoveOnly ?? false
        })
      ),
      capture: piece.capture.map(
        (pattern) => create(MovePatternSchema, {
          id: pattern.id,
          kind: pattern.kind,
          vectors: pattern.vectors.map(vecToPb),
          maxRange: pattern.maxRange,
          firstMoveOnly: pattern.firstMoveOnly ?? false
        })
      ),
      flags: create(PieceFlagsSchema, { ...piece.flags }),
      effects: piece.effects.map(
        (effect) => create(EffectSchema, {
          kind: effect.kind,
          radius: effect.kind === "explosion" ? effect.radius : void 0,
          pieceTypeId: effect.kind === "spawn" ? effect.pieceTypeId : void 0,
          offset: effect.kind === "spawn" ? vecToPb(effect.offset) : void 0
        })
      ),
      promotion: piece.promotion ? create(PromotionSchema, { typeIds: [...piece.promotion.typeIds] }) : void 0,
      art: (piece.art ?? []).map(
        (layer) => create(PieceArtLayerSchema, {
          shape: layer.shape,
          x: layer.x,
          y: layer.y,
          scale: layer.scale,
          crown: layer.crown ?? false
        })
      ),
      images: [...piece.images ?? []],
      lives: piece.lives,
      presentation: piece.presentation
    });
  }
  function noteToPb(note) {
    return create(NoteSchema, { author: note.author, text: note.text });
  }
  function orientationsAfter(state) {
    const orientations = {};
    for (let y = 0; y < state.board.length; y++) {
      for (let x2 = 0; x2 < state.board[y].length; x2++) {
        const id = state.board[y][x2];
        if (!id) continue;
        const inst = state.pieces[id];
        if (!inst) continue;
        orientations[squareName(state.variant, x2, y)] = ((inst.orientation ?? 0) % 8 + 8) % 8;
      }
    }
    return orientations;
  }
  function shouldTraceOrientations(state) {
    if (state.variant.rules?.includes("turning")) return true;
    return Object.values(state.pieces).some((piece) => (piece.orientation ?? 0) % 8 !== 0);
  }
  function traceEventsFor(before, after, move, promotionTypeId) {
    const events = [];
    if (move.to.x !== move.finalTo.x || move.to.y !== move.finalTo.y) {
      events.push(create(TraceEventSchema, {
        kind: "portal",
        to: vecToPb(move.to),
        finalTo: vecToPb(move.finalTo)
      }));
    }
    const swapped = move.effects.some((effect) => effect.kind === "swap") && !!move.capturedId;
    if (move.capturedId && !swapped) {
      events.push(create(TraceEventSchema, {
        kind: move.capturedAt ? "en-passant" : "capture",
        capturedAt: vecToPb(move.capturedAt ?? move.finalTo)
      }));
    }
    if (move.castle) events.push(create(TraceEventSchema, { kind: "castle" }));
    if (swapped) events.push(create(TraceEventSchema, { kind: "swap" }));
    for (const effect of move.effects) {
      if (effect.kind !== "spawn") continue;
      const sx = move.from.x + effect.offset.x;
      const sy = move.from.y + effect.offset.y;
      const occupant = after.board[sy]?.[sx];
      if (occupant?.startsWith(`spawn|${totalPly(before)}|`)) {
        events.push(create(TraceEventSchema, { kind: "spawn", spawnedTypeId: effect.pieceTypeId }));
      }
    }
    if (promotionTypeId) {
      events.push(create(TraceEventSchema, { kind: "promotion", promotionTypeId }));
    }
    const record = after.moveHistory[after.moveHistory.length - 1];
    for (const blast of record?.blasts ?? []) {
      events.push(create(TraceEventSchema, {
        kind: "explosion",
        radius: blast.radius,
        victims: blast.victims.map(vecToPb)
      }));
    }
    return events;
  }
  function moveClockToPb(input) {
    if (!input) return void 0;
    if (input.elapsedMs === void 0 && input.remainingMs === void 0 && input.playedAt === void 0) return void 0;
    return create(MoveClockSchema, {
      elapsedMs: input.elapsedMs !== void 0 ? uint64(input.elapsedMs) : void 0,
      remainingMs: input.remainingMs !== void 0 ? uint64(input.remainingMs) : void 0,
      playedAt: input.playedAt
    });
  }
  function stableStringify(value) {
    if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
    if (value && typeof value === "object") {
      const entries = Object.entries(value).filter(([, item]) => item !== void 0).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`);
      return `{${entries.join(",")}}`;
    }
    return JSON.stringify(value) ?? "undefined";
  }
  function dynamicStateForCompare(state) {
    return {
      board: state.board,
      pieces: state.pieces,
      pieceTypes: state.pieceTypes,
      turn: state.turn,
      captured: state.captured,
      winner: state.winner,
      scores: state.scores,
      checks: state.checks,
      hands: state.hands,
      startKey: state.startKey,
      positionCounts: state.positionCounts,
      priorMove: state.priorMove,
      plyOffset: state.plyOffset,
      status: state.status,
      randomSeed: state.randomSeed
    };
  }
  function isVariantSetupState(state) {
    return stableStringify(dynamicStateForCompare(state)) === stableStringify(dynamicStateForCompare(createInitialState(state.variant)));
  }
  function replayedStateForCompare(state) {
    return {
      board: state.board,
      pieces: state.pieces,
      pieceTypes: state.pieceTypes,
      turn: state.turn,
      captured: state.captured,
      scores: state.scores,
      checks: state.checks,
      hands: state.hands,
      randomSeed: state.randomSeed
    };
  }
  function sameReplayedPosition(a, b) {
    return stableStringify(replayedStateForCompare(a)) === stableStringify(replayedStateForCompare(b));
  }
  function samePieceType(a, b) {
    return !!a && !!b && stableStringify(a) === stableStringify(b);
  }
  function positionToPb(state) {
    const squares = /* @__PURE__ */ new Map();
    for (let y = 0; y < state.board.length; y++) {
      for (let x2 = 0; x2 < state.board[y].length; x2++) {
        const id = state.board[y][x2];
        if (id) squares.set(id, { x: x2, y });
      }
    }
    const pieces = Object.keys(state.pieces).flatMap((id) => {
      const inst = state.pieces[id];
      const square = squares.get(id);
      return inst && square ? [create(PositionPieceSchema, {
        id: inst.id,
        typeId: inst.typeId,
        team: inst.team,
        square: vecToPb(square),
        hasMoved: inst.hasMoved,
        orientation: inst.orientation,
        lives: inst.lives,
        staggered: inst.staggered ?? false,
        staggerRecovered: inst.staggerRecovered ?? false,
        promotedFrom: inst.promotedFrom
      })] : [];
    });
    const extraPieceTypes = Object.values(state.pieceTypes).filter((piece) => !samePieceType(piece, state.variant.pieceTypes.find((candidate) => candidate.id === piece.id))).map(pieceToPb);
    return create(PositionStartSchema, {
      turn: state.turn,
      pieces,
      captured: state.captured.map((piece) => create(CapturedPieceSchema, { ...piece })),
      hands: Object.entries(state.hands ?? {}).map(([team, hand]) => create(TeamHandSchema, {
        team,
        pieces: Object.fromEntries(Object.entries(hand).filter(([, count]) => count > 0))
      })),
      scores: { ...state.scores },
      checks: state.checks ? { ...state.checks } : {},
      randomSeed: state.randomSeed,
      startKey: state.startKey,
      positionCounts: state.positionCounts ? { ...state.positionCounts } : {},
      priorMove: state.priorMove ? create(PriorMoveSchema, {
        pieceId: state.priorMove.pieceId,
        pass: state.priorMove.pass ?? false,
        from: vecToPb(state.priorMove.from),
        to: vecToPb(state.priorMove.to),
        finalTo: vecToPb(state.priorMove.finalTo)
      }) : void 0,
      plyOffset: state.plyOffset ?? 0,
      extraPieceTypes,
      winner: state.winner ?? "",
      status: state.status === "active" ? "" : state.status
    });
  }
  function sameRecord(a, b) {
    return stableStringify(a) === stableStringify(b);
  }
  function gameDescendsFrom(start, game) {
    if (start.variant !== game.variant && stableStringify(start.variant) !== stableStringify(game.variant)) return false;
    if (start.moveHistory.length > game.moveHistory.length) return false;
    if (start.startKey && game.startKey && start.startKey !== game.startKey) return false;
    for (let index = 0; index < start.moveHistory.length; index++) {
      if (!sameRecord(start.moveHistory[index], game.moveHistory[index])) return false;
    }
    let replayed = start;
    try {
      for (const record of game.moveHistory.slice(start.moveHistory.length)) {
        replayed = rollRandomPieces(applyMove(replayed, record.move, { compute: false }), record.move.pieceId);
      }
    } catch {
      return false;
    }
    return sameReplayedPosition(replayed, game);
  }
  function buildGcnDocument(game, options = {}) {
    const rawStart = options.startState ?? createInitialState(game.variant);
    const customStart = !isVariantSetupState(rawStart);
    if (customStart && !gameDescendsFrom(rawStart, game)) {
      throw new Error("GCN start state is not an ancestor of the exported game");
    }
    const basePly = customStart ? rawStart.moveHistory.length : 0;
    const startState = customStart ? positionAsStart(rawStart) : createInitialState(game.variant);
    const records = game.moveHistory.slice(basePly);
    const states = [startState];
    const moves = [];
    for (let index = 0; index < records.length; index++) {
      const record = records[index];
      const before = states[states.length - 1];
      const seedBefore = (before.randomSeed ?? before.variant.randomSeed ?? 1) >>> 0;
      const applied = applyMove(before, record.move, { san: true });
      const after = rollRandomPieces(applied, record.move.pieceId);
      states.push(after);
      const replayed = after.moveHistory[after.moveHistory.length - 1];
      const seedAfter = (after.randomSeed ?? after.variant.randomSeed ?? 1) >>> 0;
      const orientations = shouldTraceOrientations(after) ? orientationsAfter(after) : {};
      const trace = create(MoveTraceSchema, {
        san: replayed?.san,
        events: traceEventsFor(before, after, record.move, replayed?.move.promotionTypeId),
        randomSeedBefore: seedBefore,
        randomSeedAfter: seedAfter,
        orientationsAfter: orientations,
        positionKey: replayed?.positionKey
      });
      moves.push(create(GcnMoveSchema, {
        index,
        fork: 0,
        pass: record.move.pass ?? false,
        from: record.move.pass ? void 0 : vecToPb(record.move.from),
        to: record.move.pass ? void 0 : vecToPb(record.move.to),
        finalTo: record.move.pass ? void 0 : vecToPb(record.move.finalTo),
        drop: record.move.drop ? create(DropSchema, { typeId: record.move.drop.typeId }) : void 0,
        promotionTypeId: record.move.promotionTypeId,
        roll: record.move.roll,
        clock: moveClockToPb(options.moveClocks?.[basePly + index]),
        trace,
        notes: (options.moveNotes?.[basePly + index] ?? []).map(noteToPb)
      }));
    }
    if (!sameReplayedPosition(states[states.length - 1], game)) {
      throw new Error("GCN start state does not replay to the exported game");
    }
    const metaInput = options.meta;
    const meta = metaInput && (metaInput.event || metaInput.players?.length || metaInput.startedAt || metaInput.endedAt || metaInput.source) ? create(MetadataSchema, {
      event: metaInput.event ?? "",
      players: (metaInput.players ?? []).map((player) => create(PlayerSchema, { ...player })),
      startedAt: metaInput.startedAt ?? "",
      endedAt: metaInput.endedAt ?? "",
      source: metaInput.source ?? ""
    }) : void 0;
    const ending = game.winner ? create(EndingSchema, {
      winner: game.winner,
      status: game.status,
      reason: options.endingReason,
      ratingChanges: options.ratingChanges ?? {},
      clockMs: Object.fromEntries(
        Object.entries(options.clockMs ?? {}).map(([team, ms]) => [team, uint64(ms)])
      )
    }) : void 0;
    return create(GcnDocumentSchema, {
      version: GCN_VERSION,
      meta,
      variant: variantToPb(game.variant),
      start: create(StartSchema, {
        kind: customStart ? "position" : "variant-setup",
        position: customStart ? positionToPb(startState) : void 0,
        clock: options.clock ? create(ClockConfigSchema, {
          initialMs: uint64(options.clock.initialMs),
          incrementMs: uint64(options.clock.incrementMs),
          delayMs: uint64(options.clock.delayMs ?? 0)
        }) : void 0
      }),
      forks: [],
      moves,
      ending,
      notes: (options.notes ?? []).map(noteToPb)
    });
  }
  function encodeGcnBinary(doc) {
    return gzipSync(toBinary(GcnDocumentSchema, doc), { level: 9 });
  }
  function encodeGcn(doc) {
    return `${GCN_PREFIX}${toBase64Url(encodeGcnBinary(doc))}`;
  }
  function toGcn(game, options) {
    return encodeGcn(buildGcnDocument(game, options));
  }

  // ios/engine-entry.mjs
  var parse = (json) => JSON.parse(json);
  var out = (value) => JSON.stringify(value);
  function templateById(id) {
    return TEMPLATES.find((template) => template.id === id) ?? TEMPLATES[0];
  }
  function legalMoveFor(state, wanted) {
    const controlled = controlledTeamId(state.variant, state.turn);
    if (!wanted.drop) {
      const limbo = Object.values(state.pieces).find(
        (piece) => piece.team === controlled && piece.displaced?.x === wanted.from.x && piece.displaced?.y === wanted.from.y
      );
      if (!limbo) {
        const id = state.board[wanted.from.y]?.[wanted.from.x];
        const inst = id ? state.pieces[id] : void 0;
        if (!inst || inst.team !== controlled) return null;
      }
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
    exportGcn(stateJson) {
      return toGcn(parse(stateJson));
    },
    legalMoves(stateJson, x2, y) {
      return out(getLegalMoves(parse(stateJson), x2, y));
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
