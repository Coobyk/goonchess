import Foundation
import JavaScriptCore

enum EngineError: LocalizedError {
    case missingBundle
    case missingFunction(String)
    case javaScript(String)
    case invalidResponse

    var errorDescription: String? {
        switch self {
        case .missingBundle: return "The bundled Goonchess rules engine is missing."
        case .missingFunction(let name): return "The rules engine does not expose \(name)."
        case .javaScript(let message): return message
        case .invalidResponse: return "The rules engine returned an unreadable response."
        }
    }
}

final class GoonEngine {
    private let context: JSContext
    private let encoder = JSONEncoder()
    private let decoder = JSONDecoder()

    init() throws {
        guard let url = Bundle.main.url(forResource: "goonchess-engine", withExtension: "js") else {
            throw EngineError.missingBundle
        }
        let source = try String(contentsOf: url, encoding: .utf8)
        context = JSContext()!
        context.evaluateScript(source)
        if let exception = context.exception {
            throw EngineError.javaScript(exception.toString())
        }
    }

    private func engineObject() throws -> JSValue {
        guard let object = context.objectForKeyedSubscript("GoonIOS"), !object.isUndefined else {
            throw EngineError.missingFunction("GoonIOS")
        }
        return object
    }

    private func jsonString<T: Encodable>(_ value: T) throws -> String {
        let data = try encoder.encode(value)
        return String(data: data, encoding: .utf8) ?? "{}"
    }

    private func call<T: Decodable>(_ name: String, arguments: [Any]) throws -> T {
        let object = try engineObject()
        guard let function = object.objectForKeyedSubscript(name), !function.isUndefined else {
            throw EngineError.missingFunction(name)
        }
        context.exception = nil
        guard let value = function.call(withArguments: arguments) else {
            throw EngineError.invalidResponse
        }
        if let exception = context.exception {
            throw EngineError.javaScript(exception.toString())
        }
        guard value.isString, let string = value.toString(), let data = string.data(using: .utf8) else {
            throw EngineError.invalidResponse
        }
        return try decoder.decode(T.self, from: data)
    }

    func templates() throws -> [TemplateInfo] {
        try call("templates", arguments: [])
    }

    func createGame(templateID: String) throws -> EngineGameResult {
        try call("createGame", arguments: [templateID])
    }

    func blankVariant(width: Int, height: Int) throws -> Variant {
        try call("blankVariant", arguments: [width, height])
    }

    func makePiece(_ spec: CustomPieceSpec) throws -> PieceType {
        try call("makePiece", arguments: [try jsonString(spec)])
    }

    func createCustomGame(variant: Variant) throws -> EngineGameResult {
        try call("createCustomGame", arguments: [try jsonString(variant)])
    }

    func legalMoves(state: GameState, x: Int, y: Int) throws -> [Move] {
        try call("legalMoves", arguments: [try jsonString(state), x, y])
    }

    func dropMoves(state: GameState, typeID: String?) throws -> [Move] {
        let typeArgument: Any = (typeID as Any?) ?? NSNull()
        let moves: [Move] = try call("dropMoves", arguments: [try jsonString(state), typeArgument])
        return moves
    }

    func passMove(state: GameState) throws -> Move? {
        try call("passMove", arguments: [try jsonString(state)])
    }

    func rollDice(state: GameState, pieceID: String) throws -> EngineGameResult {
        try call("rollDice", arguments: [try jsonString(state), pieceID])
    }

    func applyMove(state: GameState, move: Move) throws -> EngineGameResult {
        try call("applyMove", arguments: [try jsonString(state), try jsonString(move)])
    }

    func botMove(state: GameState, level: String, seed: Int, timeBudgetMs: Int? = nil) throws -> BotResult {
        try call("botMove", arguments: [try jsonString(state), level, seed, timeBudgetMs ?? 0])
    }
}
