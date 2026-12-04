import Foundation

struct Vec: Codable, Hashable {
    var x: Int
    var y: Int
}

enum Terrain: String, Codable {
    case normal, void, wall, portal, oneway
}

struct Tile: Codable, Hashable {
    var terrain: Terrain
    var target: Vec?
}

struct BoardConfig: Codable, Hashable {
    var width: Int
    var height: Int
    var tiles: [[Tile]]
}

struct TeamConfig: Codable, Hashable {
    var id: String
    var name: String
    var color: String
    var forward: String
}

enum PieceIcon: String, Codable {
    case king, queen, rook, bishop, knight, pawn, custom
}

struct PieceArtLayer: Codable, Hashable {
    var shape: String
    var x: Double
    var y: Double
    var scale: Double
    var crown: Bool?
}

struct MovePattern: Codable, Hashable {
    var id: String
    var kind: String
    var vectors: [Vec]
    var maxRange: Int
    var firstMoveOnly: Bool?
}

struct PieceFlags: Codable, Hashable {
    var jump: Bool
    var mustCapture: Bool
    var uncapturable: Bool
    var royal: Bool
    var movesOnce: Bool
    var mirror: Bool
    var enPassant: Bool
    var dice: Bool
    var random: Bool
    var predator: Bool
}

enum Effect: Codable, Hashable {
    case swap
    case explosion(radius: Int)
    case spawn(pieceTypeId: String, offset: Vec)

    private enum CodingKeys: String, CodingKey {
        case kind, radius, pieceTypeId, offset
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let kind = try container.decode(String.self, forKey: .kind)
        switch kind {
        case "swap": self = .swap
        case "explosion": self = .explosion(radius: try container.decode(Int.self, forKey: .radius))
        case "spawn":
            self = .spawn(
                pieceTypeId: try container.decode(String.self, forKey: .pieceTypeId),
                offset: try container.decode(Vec.self, forKey: .offset)
            )
        default:
            throw DecodingError.dataCorruptedError(forKey: .kind, in: container, debugDescription: "Unknown effect kind \(kind)")
        }
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        switch self {
        case .swap:
            try container.encode("swap", forKey: .kind)
        case .explosion(let radius):
            try container.encode("explosion", forKey: .kind)
            try container.encode(radius, forKey: .radius)
        case .spawn(let pieceTypeId, let offset):
            try container.encode("spawn", forKey: .kind)
            try container.encode(pieceTypeId, forKey: .pieceTypeId)
            try container.encode(offset, forKey: .offset)
        }
    }
}

struct Promotion: Codable, Hashable {
    var typeIds: [String]
}

struct PieceType: Codable, Hashable {
    var lives: Int?
    var presentation: String?
    var id: String
    var name: String
    var icon: PieceIcon
    var symbol: String
    var value: Double
    var move: [MovePattern]
    var capture: [MovePattern]
    var flags: PieceFlags
    var effects: [Effect]
    var promotion: Promotion?
    var art: [PieceArtLayer]?
    var images: [String]?
}

struct SetupPiece: Codable, Hashable {
    var typeId: String
    var team: String
    var x: Int
    var y: Int
}

enum WinConditionKind: String, Codable, CaseIterable {
    case checkmate, kingCapture, elimination, points, center, threeCheck, antichess, race, predator

    var title: String {
        switch self {
        case .checkmate: return "Checkmate"
        case .kingCapture: return "King Capture"
        case .elimination: return "Elimination"
        case .points: return "Points"
        case .center: return "Center"
        case .threeCheck: return "Three-Check"
        case .antichess: return "Antichess"
        case .race: return "Race"
        case .predator: return "Predator"
        }
    }
}

struct WinCondition: Codable, Hashable {
    var id: String
    var kind: WinConditionKind
    var threshold: Int?
}

enum VariantRule: String, Codable, CaseIterable {
    case atomic, crazyhouse, forcedCapture, noCheck, noCastle, predator, loyalty, hypergamy, spinning, turning, puppet

    var title: String {
        switch self {
        case .atomic: return "Atomic"
        case .crazyhouse: return "Crazyhouse"
        case .forcedCapture: return "Forced Capture"
        case .noCheck: return "No Check"
        case .noCastle: return "No Castling"
        case .predator: return "Predator"
        case .loyalty: return "Loyalty"
        case .hypergamy: return "Hypergamy"
        case .spinning: return "Spinning"
        case .turning: return "Turning"
        case .puppet: return "Puppet"
        }
    }
}

struct Variant: Codable, Hashable {
    var schema: Int
    var id: String
    var name: String
    var description: String
    var board: BoardConfig
    var teams: [TeamConfig]
    var pieceTypes: [PieceType]
    var setup: [SetupPiece]
    var winConditions: [WinCondition]
    var rules: [VariantRule]?
    var randomSeed: Int?
}

struct CastleInfo: Codable, Hashable {
    var rookId: String
    var rookFrom: Vec
    var rookTo: Vec
    var dir: Int?
}

struct DropRef: Codable, Hashable {
    var typeId: String
}

struct Move: Codable, Hashable {
    var pass: Bool?
    var from: Vec
    var to: Vec
    var pieceId: String
    var capturedId: String?
    var capturedAt: Vec?
    var effects: [Effect]
    var finalTo: Vec
    var promotionTypeId: String?
    var roll: Int?
    var promotionOptions: [String]?
    var castle: CastleInfo?
    var drop: DropRef?
}

extension Move: Identifiable {
    var id: String { "\(pieceId)-\(from.x)-\(from.y)-\(finalTo.x)-\(finalTo.y)-\(drop?.typeId ?? "")" }
}

struct Blast: Codable, Hashable {
    var x: Int
    var y: Int
    var radius: Int
    var victims: [Vec]
}

struct MoveRecord: Codable, Hashable {
    var move: Move
    var team: String
    var notation: String
    var san: String?
    var positionKey: String?
    var repeats: Int?
    var capturedName: String?
    var blasts: [Blast]?
    var origin: Vec?
}

struct PieceInstance: Codable, Hashable {
    var orientation: Int?
    var lives: Int?
    var staggered: Bool?
    var staggerRecovered: Bool?
    var id: String
    var typeId: String
    var team: String
    var hasMoved: Bool
    var promotedFrom: String?
}

struct CapturedPiece: Codable, Hashable {
    var team: String
    var typeId: String
    var by: String
}

struct RollState: Codable, Hashable {
    var pieceId: String
    var value: Int
}

struct GameState: Codable, Hashable {
    var variant: Variant
    var board: [[String?]]
    var pieces: [String: PieceInstance]
    var pieceTypes: [String: PieceType]
    var turn: String
    var moveHistory: [MoveRecord]
    var captured: [CapturedPiece]
    var winner: String?
    var scores: [String: Double]
    var checks: [String: Int]?
    var hands: [String: [String: Int]]?
    var roll: RollState?
    var startKey: String?
    var positionCounts: [String: Int]?
    var priorMove: Move?
    var plyOffset: Int?
    var status: String
    var randomSeed: Int?
}

struct TemplateInfo: Codable, Hashable, Identifiable {
    var id: String
    var name: String
    var description: String
}

struct EngineGameResult: Codable {
    var state: GameState
    var check: Bool
    var lastRecord: MoveRecord?
}

struct BotResult: Codable {
    var move: Move?
    var score: Double?
    var depth: Int?
    var elapsedMs: Double?
    var book: Bool?
}

struct CustomPieceSpec: Codable {
    var id: String
    var name: String
    var icon: String
    var symbol: String
    var value: Double
    var movement: String
    var captureMovement: String?
    var range: Int?
    var pawnCharge: Bool
    var flags: PieceFlags
}
