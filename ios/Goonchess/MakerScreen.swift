import SwiftUI

enum MakerTool: String, CaseIterable, Identifiable {
    case piece = "Pieces"
    case terrain = "Terrain"
    case erase = "Erase"
    var id: String { rawValue }
}

enum MovementKind: String, CaseIterable, Identifiable {
    case king, queen, rook, bishop, knight, pawn, custom
    var id: String { rawValue }

    var title: String {
        rawValue.prefix(1).uppercased() + rawValue.dropFirst()
    }

    var icon: PieceIcon {
        switch self {
        case .king: return .king
        case .queen: return .queen
        case .rook: return .rook
        case .bishop: return .bishop
        case .knight: return .knight
        case .pawn: return .pawn
        case .custom: return .custom
        }
    }
}

struct MakerPieceDraft: Identifiable, Hashable {
    var id: String = UUID().uuidString
    var name: String
    var symbol: String
    var movement: MovementKind
    var value: Double
    var range: Int = 0
    var royal = false
    var jump = false
    var mustCapture = false
    var uncapturable = false
    var movesOnce = false
    var mirror = true
    var enPassant = false
    var dice = false
    var random = false

    static func preset(_ movement: MovementKind) -> MakerPieceDraft {
        switch movement {
        case .king:
            return MakerPieceDraft(name: "King", symbol: "K", movement: movement, value: 0, royal: true)
        case .queen:
            return MakerPieceDraft(name: "Queen", symbol: "Q", movement: movement, value: 9)
        case .rook:
            return MakerPieceDraft(name: "Rook", symbol: "R", movement: movement, value: 5)
        case .bishop:
            return MakerPieceDraft(name: "Bishop", symbol: "B", movement: movement, value: 3)
        case .knight:
            return MakerPieceDraft(name: "Knight", symbol: "N", movement: movement, value: 3, jump: true)
        case .pawn:
            return MakerPieceDraft(name: "Pawn", symbol: "P", movement: movement, value: 1, enPassant: true)
        case .custom:
            return MakerPieceDraft(name: "Custom", symbol: "C", movement: movement, value: 3)
        }
    }

    var flags: PieceFlags {
        PieceFlags(
            jump: jump,
            mustCapture: mustCapture,
            uncapturable: uncapturable,
            royal: royal,
            movesOnce: movesOnce,
            mirror: mirror,
            enPassant: enPassant,
            dice: dice,
            random: random,
            predator: false
        )
    }
}

struct MakerScreen: View {
    @EnvironmentObject private var store: GameStore
    @State private var name = "My Variant"
    @State private var details = "Made on iOS."
    @State private var width = 8
    @State private var height = 8
    @State private var pieceDrafts: [MakerPieceDraft] = [
        .preset(.king), .preset(.queen), .preset(.rook), .preset(.bishop), .preset(.knight), .preset(.pawn)
    ]
    @State private var setup: [SetupPiece] = []
    @State private var terrainOverrides: [Vec: Terrain] = [:]
    @State private var rules = Set<VariantRule>()
    @State private var winConditions = Set<WinConditionKind>([.checkmate, .kingCapture])
    @State private var pointTarget = 20
    @State private var tool: MakerTool = .piece
    @State private var selectedPieceID: String?
    @State private var selectedTerrain: Terrain = .wall
    @State private var selectedTeam = "white"
    @State private var message: String?
    @State private var playAfterSave = false

    var body: some View {
        NavigationStack {
            Form {
                Section("Variant") {
                    TextField("Name", text: $name)
                    TextField("Description", text: $details, axis: .vertical)
                    Stepper("Width: \(width)", value: $width, in: 3...16)
                    Stepper("Height: \(height)", value: $height, in: 3...16)
                        .onChange(of: width) { _, _ in clipBoard() }
                        .onChange(of: height) { _, _ in clipBoard() }
                }

                Section("Piece types") {
                    Menu("Add piece") {
                        ForEach(MovementKind.allCases) { movement in
                            Button(movement.title) {
                                let draft = MakerPieceDraft.preset(movement)
                                pieceDrafts.append(draft)
                                selectedPieceID = draft.id
                            }
                        }
                    }
                    ForEach($pieceDrafts) { $draft in
                        MakerPieceEditor(draft: $draft)
                    }
                    .onDelete { indexes in
                        let removed = indexes.map { pieceDrafts[$0].id }
                        pieceDrafts.remove(atOffsets: indexes)
                        setup.removeAll { removed.contains($0.typeId) }
                    }
                }

                Section("Board editor") {
                    Picker("Tool", selection: $tool) {
                        ForEach(MakerTool.allCases) { Text($0.rawValue).tag($0) }
                    }
                    .pickerStyle(.segmented)

                    if tool == .piece {
                        Picker("Piece", selection: pieceSelectionBinding) {
                            ForEach(pieceDrafts) { draft in
                                Text(draft.name).tag(draft.id)
                            }
                        }
                        Picker("Army", selection: $selectedTeam) {
                            Text("White").tag("white")
                            Text("Black").tag("black")
                        }
                        .pickerStyle(.segmented)
                    } else if tool == .terrain {
                        Picker("Terrain", selection: $selectedTerrain) {
                            Text("Normal").tag(Terrain.normal)
                            Text("Wall").tag(Terrain.wall)
                            Text("Void").tag(Terrain.void)
                            Text("Portal").tag(Terrain.portal)
                            Text("One-way").tag(Terrain.oneway)
                        }
                    }

                    MakerBoardEditor(
                        width: width,
                        height: height,
                        drafts: pieceDrafts,
                        setup: $setup,
                        terrainOverrides: $terrainOverrides,
                        tool: tool,
                        selectedPieceID: pieceSelectionBinding,
                        selectedTerrain: $selectedTerrain,
                        selectedTeam: $selectedTeam
                    )
                    .frame(height: editorHeight)
                }

                Section("Rules") {
                    ForEach(VariantRule.allCases, id: \.self) { rule in
                        Toggle(rule.title, isOn: binding(for: rule, in: $rules))
                    }
                }

                Section("Win conditions") {
                    ForEach(WinConditionKind.allCases, id: \.self) { condition in
                        Toggle(condition.title, isOn: binding(for: condition, in: $winConditions))
                    }
                    if winConditions.contains(.points) {
                        Stepper("Point target: \(pointTarget)", value: $pointTarget, in: 1...200)
                    }
                }

                Section {
                    Button {
                        playAfterSave = true
                        build(save: true)
                    } label: {
                        Label("Save and play", systemImage: "play.fill")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent)

                    Button("Save only") {
                        playAfterSave = false
                        build(save: true)
                    }
                    .frame(maxWidth: .infinity)
                }
            }
            .navigationTitle("Variant Maker")
            .alert("Variant Maker", isPresented: Binding(get: { message != nil }, set: { if !$0 { message = nil } })) {
                Button("OK") { message = nil }
            } message: {
                Text(message ?? "")
            }
            .onAppear {
                if selectedPieceID == nil { selectedPieceID = pieceDrafts.first?.id }
                if setup.isEmpty { installClassicBackRank() }
            }
        }
    }

    private var editorHeight: CGFloat {
        let available = max(220, UIScreen.main.bounds.width - 32)
        return min(430, available * CGFloat(height) / CGFloat(max(width, 1)) + 8)
    }

    private var pieceSelectionBinding: Binding<String> {
        Binding(
            get: { selectedPieceID ?? pieceDrafts.first?.id ?? "" },
            set: { selectedPieceID = $0 }
        )
    }

    private func binding<T: Hashable>(for value: T, in set: Binding<Set<T>>) -> Binding<Bool> {
        Binding(
            get: { set.wrappedValue.contains(value) },
            set: { enabled in
                if enabled { set.wrappedValue.insert(value) } else { set.wrappedValue.remove(value) }
            }
        )
    }

    private func clipBoard() {
        setup.removeAll { $0.x >= width || $0.y >= height }
        terrainOverrides = terrainOverrides.filter { $0.key.x < width && $0.key.y < height }
    }

    private func installClassicBackRank() {
        guard width >= 8, height >= 6 else { return }
        let byMovement = Dictionary(grouping: pieceDrafts, by: { $0.movement }).compactMapValues { $0.first }
        guard let rook = byMovement[.rook], let knight = byMovement[.knight], let bishop = byMovement[.bishop],
              let queen = byMovement[.queen], let king = byMovement[.king], let pawn = byMovement[.pawn] else { return }
        let back = [rook, knight, bishop, queen, king, bishop, knight, rook]
        for team in ["white", "black"] {
            let rank = team == "black" ? 0 : height - 1
            let pawnRank = team == "black" ? 1 : height - 2
            for x in 0..<8 {
                setup.append(SetupPiece(typeId: back[x].id, team: team, x: x, y: rank))
                setup.append(SetupPiece(typeId: pawn.id, team: team, x: x, y: pawnRank))
            }
        }
    }

    private func build(save: Bool) {
        do {
            let variant = try buildVariant()
            guard !variant.setup.isEmpty else {
                message = "Place at least one piece before playing."
                return
            }
            guard variant.pieceTypes.contains(where: { $0.flags.royal }) || variant.winConditions.contains(where: { $0.kind != .checkmate && $0.kind != .kingCapture }) else {
                message = "Add a royal piece or choose a win condition that does not need one."
                return
            }
            if save {
                store.saveCustomVariant(variant)
            }
            if playAfterSave {
                try store.newCustomGame(variant: variant)
                message = "Saved. The new game is ready in Play."
            } else {
                message = "Variant saved."
            }
        } catch {
            message = error.localizedDescription
        }
    }

    private func buildVariant() throws -> Variant {
        var pieces: [PieceType] = []
        for draft in pieceDrafts {
            let movement: String
            let captureMovement: String?
            switch draft.movement {
            case .king: movement = "king"; captureMovement = "same"
            case .queen: movement = "all8"; captureMovement = "same"
            case .rook: movement = "orth"; captureMovement = "same"
            case .bishop: movement = "diag"; captureMovement = "same"
            case .knight: movement = "knight"; captureMovement = "same"
            case .pawn: movement = "forward"; captureMovement = "pawnCapture"
            case .custom: movement = "all8"; captureMovement = "same"
            }
            let spec = CustomPieceSpec(
                id: draft.id,
                name: draft.name,
                icon: draft.movement.icon.rawValue,
                symbol: draft.symbol,
                value: draft.value,
                movement: movement,
                captureMovement: captureMovement,
                range: draft.range,
                pawnCharge: draft.movement == .pawn,
                flags: draft.flags
            )
            pieces.append(try store.makeCustomPiece(spec))
        }

        for index in pieces.indices where pieceDrafts[index].movement == .pawn {
            let targets = pieces.enumerated()
                .filter { offset, piece in offset != index && !piece.flags.royal }
                .sorted { $0.element.value > $1.element.value }
                .prefix(4)
                .map { $0.element.id }
            if !targets.isEmpty {
                pieces[index].promotion = Promotion(typeIds: targets)
            }
        }

        let tiles = (0..<height).map { y in
            (0..<width).map { x in
                Tile(terrain: terrainOverrides[Vec(x: x, y: y)] ?? .normal, target: nil)
            }
        }
        let conditions = winConditions.sorted(by: { $0.rawValue < $1.rawValue }).map {
            WinCondition(id: UUID().uuidString, kind: $0, threshold: $0 == .points ? pointTarget : nil)
        }

        return Variant(
            schema: 1,
            id: "ios-\(UUID().uuidString)",
            name: name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "My Variant" : name,
            description: details,
            board: BoardConfig(width: width, height: height, tiles: tiles),
            teams: [
                TeamConfig(id: "white", name: "White", color: "#f4f1ea", forward: "up"),
                TeamConfig(id: "black", name: "Black", color: "#3f3f46", forward: "down")
            ],
            pieceTypes: pieces,
            setup: setup,
            winConditions: conditions.isEmpty ? [WinCondition(id: UUID().uuidString, kind: .checkmate, threshold: nil)] : conditions,
            rules: rules.isEmpty ? nil : rules.sorted(by: { $0.rawValue < $1.rawValue }),
            randomSeed: nil
        )
    }
}

struct MakerPieceEditor: View {
    @Binding var draft: MakerPieceDraft

    var body: some View {
        DisclosureGroup {
            TextField("Name", text: $draft.name)
            TextField("Symbol", text: $draft.symbol)
            Picker("Movement", selection: $draft.movement) {
                ForEach(MovementKind.allCases) { movement in
                    Text(movement.title).tag(movement)
                }
            }
            if draft.movement != .king && draft.movement != .knight && draft.movement != .pawn {
                Stepper(draft.range == 0 ? "Range: unlimited" : "Range: \(draft.range)", value: $draft.range, in: 0...16)
            }
            Stepper("Value: \(Int(draft.value))", value: $draft.value, in: 0...30)
            Toggle("Royal", isOn: $draft.royal)
            Toggle("Jump", isOn: $draft.jump)
            Toggle("Must capture", isOn: $draft.mustCapture)
            Toggle("Uncapturable", isOn: $draft.uncapturable)
            Toggle("Moves once", isOn: $draft.movesOnce)
            Toggle("Mirror movement", isOn: $draft.mirror)
            Toggle("En passant", isOn: $draft.enPassant)
            Toggle("Dice", isOn: $draft.dice)
            Toggle("Random after moving", isOn: $draft.random)
        } label: {
            HStack {
                Text(PieceVisuals.glyph(icon: draft.movement.icon, teamIndex: 0, symbol: draft.symbol))
                Text(draft.name)
                    .font(.headline)
                Spacer()
                Text("\(Int(draft.value))")
                    .foregroundStyle(.secondary)
            }
        }
    }
}

struct MakerBoardEditor: View {
    let width: Int
    let height: Int
    let drafts: [MakerPieceDraft]
    @Binding var setup: [SetupPiece]
    @Binding var terrainOverrides: [Vec: Terrain]
    let tool: MakerTool
    @Binding var selectedPieceID: String
    @Binding var selectedTerrain: Terrain
    @Binding var selectedTeam: String

    var body: some View {
        GeometryReader { geometry in
            let cell = min(geometry.size.width / CGFloat(width), geometry.size.height / CGFloat(height))
            ZStack(alignment: .topLeading) {
                ForEach(0..<height, id: \.self) { y in
                    ForEach(0..<width, id: \.self) { x in
                        square(x: x, y: y, cell: cell)
                            .position(x: CGFloat(x) * cell + cell / 2, y: CGFloat(y) * cell + cell / 2)
                    }
                }
            }
        }
    }

    @ViewBuilder
    private func square(x: Int, y: Int, cell: CGFloat) -> some View {
        let point = Vec(x: x, y: y)
        let terrain = terrainOverrides[point] ?? .normal
        let placed = setup.first(where: { $0.x == x && $0.y == y })
        let draft = placed.flatMap { item in drafts.first(where: { $0.id == item.typeId }) }

        Button {
            tap(x: x, y: y)
        } label: {
            ZStack {
                Rectangle()
                    .fill(color(x: x, y: y, terrain: terrain))
                if terrain == .portal {
                    Circle().stroke(Color.purple, lineWidth: 2).padding(cell * 0.22)
                } else if terrain == .oneway {
                    Image(systemName: "arrow.right.circle").foregroundStyle(.purple)
                } else if terrain == .wall {
                    Image(systemName: "xmark").foregroundStyle(.white.opacity(0.35))
                }
                if let placed, let draft {
                    Text(PieceVisuals.glyph(icon: draft.movement.icon, teamIndex: placed.team == "white" ? 0 : 1, symbol: draft.symbol))
                        .font(.system(size: cell * 0.68))
                        .foregroundStyle(placed.team == "white" ? .white : .black)
                        .shadow(color: placed.team == "white" ? .black : .white, radius: 0.5)
                }
            }
            .frame(width: cell, height: cell)
            .border(Color.black.opacity(0.15), width: 0.5)
        }
        .buttonStyle(.plain)
    }

    private func color(x: Int, y: Int, terrain: Terrain) -> Color {
        switch terrain {
        case .void: return Color(hex: "#181418")
        case .wall: return Color(hex: "#37343b")
        case .normal, .portal, .oneway: return (x + y) % 2 == 0 ? Color(hex: "#f0d9b5") : Color(hex: "#b58863")
        }
    }

    private func tap(x: Int, y: Int) {
        let point = Vec(x: x, y: y)
        switch tool {
        case .piece:
            guard !selectedPieceID.isEmpty else { return }
            setup.removeAll { $0.x == x && $0.y == y }
            setup.append(SetupPiece(typeId: selectedPieceID, team: selectedTeam, x: x, y: y))
        case .terrain:
            if selectedTerrain == .normal {
                terrainOverrides.removeValue(forKey: point)
            } else {
                terrainOverrides[point] = selectedTerrain
            }
        case .erase:
            setup.removeAll { $0.x == x && $0.y == y }
            terrainOverrides.removeValue(forKey: point)
        }
    }
}
