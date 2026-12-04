import Foundation
import SwiftUI

enum BotLevelOption: String, CaseIterable, Identifiable {
    case off, casual, normal, strong

    var id: String { rawValue }

    var title: String {
        switch self {
        case .off: return "Two players"
        case .casual: return "Casual bot"
        case .normal: return "Normal bot"
        case .strong: return "Strong bot"
        }
    }
}

@MainActor
final class GameStore: ObservableObject {
    @Published var templates: [TemplateInfo] = []
    @Published var state: GameState?
    @Published var check = false
    @Published var selected: Vec?
    @Published var legalMoves: [Move] = []
    @Published var selectedPocketType: String?
    @Published var pendingPromotion: Move?
    @Published var botLevel: BotLevelOption {
        didSet { UserDefaults.standard.set(botLevel.rawValue, forKey: Self.botLevelKey) }
    }
    @Published var botThinking = false
    @Published var errorMessage: String?
    @Published var customVariants: [Variant] = []

    private let engine: GoonEngine?
    private let botQueue = DispatchQueue(label: "com.coobyk.goonchess.bot", qos: .userInitiated)
    private var botEngine: GoonEngine?
    private var botToken = UUID()
    private var undoStates: [GameState] = []

    private static let stateKey = "goonchess.currentState"
    private static let customKey = "goonchess.customVariants"
    private static let botLevelKey = "goonchess.botLevel"

    init() {
        botLevel = BotLevelOption(rawValue: UserDefaults.standard.string(forKey: Self.botLevelKey) ?? "") ?? .off
        engine = try? GoonEngine()
        if let engine {
            do {
                templates = try engine.templates()
                loadCustomVariants()
                if let saved = Self.savedState() {
                    state = saved
                    check = false
                } else {
                    try newGame(templateID: "classic")
                }
                scheduleBotIfNeeded()
            } catch {
                errorMessage = error.localizedDescription
            }
        } else {
            errorMessage = EngineError.missingBundle.localizedDescription
        }
    }

    func newGame(templateID: String) throws {
        guard let engine else { return }
        botToken = UUID()
        let result = try engine.createGame(templateID: templateID)
        state = result.state
        check = result.check
        undoStates = [result.state]
        clearSelection()
        pendingPromotion = nil
        persistState()
        scheduleBotIfNeeded()
    }

    func newCustomGame(variant: Variant) throws {
        guard let engine else { return }
        botToken = UUID()
        let result = try engine.createCustomGame(variant: variant)
        state = result.state
        check = result.check
        undoStates = [result.state]
        clearSelection()
        pendingPromotion = nil
        persistState()
        scheduleBotIfNeeded()
    }

    func blankVariant(width: Int, height: Int) throws -> Variant {
        guard let engine else { throw EngineError.missingBundle }
        return try engine.blankVariant(width: width, height: height)
    }

    func makeCustomPiece(_ spec: CustomPieceSpec) throws -> PieceType {
        guard let engine else { throw EngineError.missingBundle }
        return try engine.makePiece(spec)
    }

    func selectSquare(x: Int, y: Int) {
        guard let engine, var position = state, position.winner == nil, !botThinking else { return }
        let target = Vec(x: x, y: y)

        if selectedPocketType != nil {
            if let move = legalMoves.first(where: { $0.finalTo == target }) {
                perform(move)
            } else {
                clearSelection()
            }
            return
        }

        if selected != nil, let move = legalMoves.first(where: { $0.finalTo == target }) {
            perform(move)
            return
        }

        guard y >= 0, y < position.board.count, x >= 0, x < position.board[y].count,
              let pieceID = position.board[y][x],
              let instance = position.pieces[pieceID],
              instance.team == controlledTeamID(position) else {
            clearSelection()
            return
        }

        do {
            if position.pieceTypes[instance.typeId]?.flags.dice == true {
                position = try engine.rollDice(state: position, pieceID: pieceID).state
                state = position
            }
            selected = target
            legalMoves = try engine.legalMoves(state: position, x: x, y: y)
            selectedPocketType = nil
            pendingPromotion = nil
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func selectPocket(typeID: String) {
        guard let engine, let position = state, position.winner == nil, !botThinking else { return }
        if selectedPocketType == typeID {
            clearSelection()
            return
        }
        do {
            legalMoves = try engine.dropMoves(state: position, typeID: typeID)
            selectedPocketType = typeID
            selected = Vec(x: -1, y: -1)
            pendingPromotion = nil
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func passIfStaggered() {
        guard let engine, let position = state else { return }
        do {
            if let move = try engine.passMove(state: position) {
                perform(move)
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func perform(_ move: Move, promotionTypeID: String? = nil) {
        guard let engine, let position = state, position.winner == nil else { return }
        let choices = move.promotionOptions ?? []
        if choices.count > 1, promotionTypeID == nil {
            pendingPromotion = move
            selected = nil
            legalMoves = []
            return
        }

        var played = move
        played.promotionTypeId = promotionTypeID ?? choices.first
        do {
            botToken = UUID()
            botThinking = false
            let result = try engine.applyMove(state: position, move: played)
            undoStates.append(result.state)
            state = result.state
            check = result.check
            clearSelection()
            pendingPromotion = nil
            persistState()
            scheduleBotIfNeeded()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func choosePromotion(typeID: String) {
        guard let move = pendingPromotion else { return }
        pendingPromotion = nil
        perform(move, promotionTypeID: typeID)
    }

    func cancelPromotion() {
        pendingPromotion = nil
    }

    func undo() {
        guard undoStates.count > 1 else { return }
        botToken = UUID()
        botThinking = false
        undoStates.removeLast()
        state = undoStates.last
        clearSelection()
        pendingPromotion = nil
        check = false
        persistState()
    }

    func saveCustomVariant(_ variant: Variant) {
        if let index = customVariants.firstIndex(where: { $0.id == variant.id }) {
            customVariants[index] = variant
        } else {
            customVariants.append(variant)
        }
        persistCustomVariants()
    }

    func deleteCustomVariant(id: String) {
        customVariants.removeAll { $0.id == id }
        persistCustomVariants()
    }

    func controlledTeamID(_ position: GameState) -> String {
        guard position.variant.rules?.contains(.puppet) == true, position.variant.teams.count > 1 else {
            return position.turn
        }
        guard let index = position.variant.teams.firstIndex(where: { $0.id == position.turn }) else { return position.turn }
        return position.variant.teams[(index + 1) % position.variant.teams.count].id
    }

    func teamColor(_ teamID: String) -> Color {
        guard let team = state?.variant.teams.first(where: { $0.id == teamID }) else { return .primary }
        return Color(hex: team.color)
    }

    var canUndo: Bool { undoStates.count > 1 }

    var botTeamID: String? {
        guard let teams = state?.variant.teams, teams.count > 1 else { return nil }
        return teams[1].id
    }

    private func clearSelection() {
        selected = nil
        legalMoves = []
        selectedPocketType = nil
    }

    private func scheduleBotIfNeeded() {
        guard botLevel != .off,
              let position = state,
              position.winner == nil,
              let botTeam = botTeamID,
              position.turn == botTeam else { return }

        let snapshot = position
        let token = UUID()
        botToken = token
        botThinking = true
        let level = botLevel.rawValue
        let seed = Int.random(in: 0..<1_000_000_000)

        botQueue.async { [weak self] in
            guard let self else { return }
            do {
                if self.botEngine == nil { self.botEngine = try GoonEngine() }
                guard let result = try self.botEngine?.botMove(state: snapshot, level: level, seed: seed) else { return }
                DispatchQueue.main.async {
                    guard self.botToken == token else { return }
                    self.botThinking = false
                    if let move = result.move {
                        self.perform(move, promotionTypeID: move.promotionTypeId)
                    }
                }
            } catch {
                DispatchQueue.main.async {
                    guard self.botToken == token else { return }
                    self.botThinking = false
                    self.errorMessage = error.localizedDescription
                }
            }
        }
    }

    private func persistState() {
        guard let state else { return }
        if let data = try? JSONEncoder().encode(state) {
            UserDefaults.standard.set(data, forKey: Self.stateKey)
        }
    }

    private static func savedState() -> GameState? {
        guard let data = UserDefaults.standard.data(forKey: stateKey) else { return nil }
        return try? JSONDecoder().decode(GameState.self, from: data)
    }

    private func loadCustomVariants() {
        guard let data = UserDefaults.standard.data(forKey: Self.customKey) else { return }
        customVariants = (try? JSONDecoder().decode([Variant].self, from: data)) ?? []
    }

    private func persistCustomVariants() {
        if let data = try? JSONEncoder().encode(customVariants) {
            UserDefaults.standard.set(data, forKey: Self.customKey)
        }
    }
}
