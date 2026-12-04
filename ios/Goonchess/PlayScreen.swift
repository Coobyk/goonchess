import SwiftUI

struct PlayScreen: View {
    @EnvironmentObject private var store: GameStore

    var body: some View {
        Group {
            if let position = store.state {
                ScrollView {
                    VStack(spacing: 12) {
                        statusCard(position)
                        BoardView(position: position)
                            .frame(maxWidth: 560)
                            .frame(height: min(UIScreen.main.bounds.width - 24, 560))
                        pocketRow(position)
                        actionRow(position)
                        moveHistory(position)
                    }
                    .padding(12)
                }
                .background(Color(hex: "#17141b"))
                .sheet(item: promotionBinding) { move in
                    PromotionSheet(move: move)
                        .environmentObject(store)
                        .presentationDetents([.medium])
                }
                .alert("Goonchess", isPresented: errorBinding) {
                    Button("OK") { store.errorMessage = nil }
                } message: {
                    Text(store.errorMessage ?? "")
                }
            } else {
                ContentUnavailableView("Goonchess could not start", systemImage: "exclamationmark.triangle", description: Text(store.errorMessage ?? "The rules engine failed to load."))
            }
        }
    }

    private var promotionBinding: Binding<Move?> {
        Binding(
            get: { store.pendingPromotion },
            set: { if $0 == nil { store.cancelPromotion() } }
        )
    }

    private var errorBinding: Binding<Bool> {
        Binding(
            get: { store.errorMessage != nil },
            set: { if !$0 { store.errorMessage = nil } }
        )
    }

    @ViewBuilder
    private func statusCard(_ position: GameState) -> some View {
        let turnTeam = position.variant.teams.first(where: { $0.id == position.turn })
        VStack(spacing: 8) {
            HStack {
                VStack(alignment: .leading, spacing: 3) {
                    Text(position.variant.name)
                        .font(.headline)
                    if let winner = position.winner {
                        if winner == "draw" {
                            Text("Draw — \(position.status)")
                                .foregroundStyle(.secondary)
                        } else {
                            Text("\(teamName(position, winner)) wins — \(position.status)")
                                .foregroundStyle(.green)
                        }
                    } else {
                        HStack(spacing: 6) {
                            Circle()
                                .fill(Color(hex: turnTeam?.color ?? "#ffffff"))
                                .frame(width: 10, height: 10)
                            Text("\(turnTeam?.name ?? position.turn) to move")
                                .foregroundStyle(.secondary)
                            if store.check {
                                Text("CHECK")
                                    .font(.caption.weight(.black))
                                    .foregroundStyle(.red)
                            }
                            if store.botThinking {
                                ProgressView()
                                    .controlSize(.small)
                            }
                        }
                    }
                }
                Spacer()
                if let checkCount = position.checks, !checkCount.isEmpty {
                    HStack(spacing: 8) {
                        ForEach(position.variant.teams, id: \.id) { team in
                            if let count = checkCount[team.id], count > 0 {
                                Text("\(team.name.prefix(1)): \(count)")
                                    .font(.caption.monospacedDigit())
                                    .foregroundStyle(.secondary)
                            }
                        }
                    }
                }
            }

            if !position.captured.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 5) {
                        ForEach(Array(position.captured.suffix(18).enumerated()), id: \.offset) { _, captured in
                            if let piece = position.pieceTypes[captured.typeId] {
                                let index = position.variant.teams.firstIndex(where: { $0.id == captured.team }) ?? 0
                                PieceView(piece: piece, instance: nil, teamIndex: index, color: Color(hex: position.variant.teams[safe: index]?.color ?? "#888888"), size: 20)
                            }
                        }
                    }
                }
            }
        }
        .padding(10)
        .background(Color(hex: "#232029"), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    @ViewBuilder
    private func pocketRow(_ position: GameState) -> some View {
        let team = store.controlledTeamID(position)
        if let hand = position.hands?[team], hand.values.contains(where: { $0 > 0 }) {
            VStack(alignment: .leading, spacing: 6) {
                Text("Pocket")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.secondary)
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(hand.keys.sorted(), id: \.self) { typeID in
                            if let count = hand[typeID], count > 0, let piece = position.pieceTypes[typeID] {
                                let index = position.variant.teams.firstIndex(where: { $0.id == team }) ?? 0
                                Button {
                                    store.selectPocket(typeID: typeID)
                                } label: {
                                    HStack(spacing: 3) {
                                        PieceView(piece: piece, instance: nil, teamIndex: index, color: Color(hex: position.variant.teams[safe: index]?.color ?? "#ffffff"), size: 25)
                                        Text("×\(count)")
                                            .font(.caption.monospacedDigit())
                                    }
                                    .padding(6)
                                    .background(store.selectedPocketType == typeID ? Color.blue.opacity(0.35) : Color.white.opacity(0.08), in: RoundedRectangle(cornerRadius: 8))
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                }
            }
        }
    }

    private func actionRow(_ position: GameState) -> some View {
        HStack(spacing: 10) {
            Menu {
                ForEach(BotLevelOption.allCases) { level in
                    Button {
                        store.botLevel = level
                    } label: {
                        if store.botLevel == level { Label(level.title, systemImage: "checkmark") } else { Text(level.title) }
                    }
                }
            } label: {
                Label(store.botLevel.title, systemImage: "cpu")
                    .font(.subheadline.weight(.medium))
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                    .background(Color.white.opacity(0.09), in: Capsule())
            }

            Button {
                store.undo()
            } label: {
                Label("Undo", systemImage: "arrow.uturn backward")
                    .font(.subheadline.weight(.medium))
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                    .background(Color.white.opacity(0.09), in: Capsule())
            }
            .disabled(!store.canUndo)

            Button {
                store.passIfStaggered()
            } label: {
                Label("Pass", systemImage: "forward.fill")
                    .font(.subheadline.weight(.medium))
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                    .background(Color.white.opacity(0.09), in: Capsule())
            }
            .opacity(0.85)
        }
        .foregroundStyle(.white)
    }

    @ViewBuilder
    private func moveHistory(_ position: GameState) -> some View {
        if !position.moveHistory.isEmpty {
            VStack(alignment: .leading, spacing: 6) {
                Text("Moves")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.secondary)
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        ForEach(Array(position.moveHistory.enumerated()), id: \.offset) { index, record in
                            Text("\(index + 1). \(record.san ?? record.notation)")
                                .font(.caption.monospaced())
                                .padding(.horizontal, 7)
                                .padding(.vertical, 4)
                                .background(Color.white.opacity(index % 2 == 0 ? 0.08 : 0.04), in: RoundedRectangle(cornerRadius: 6))
                        }
                    }
                }
            }
        }
    }

    private func teamName(_ position: GameState, _ id: String) -> String {
        position.variant.teams.first(where: { $0.id == id })?.name ?? id
    }
}

struct PromotionSheet: View {
    @EnvironmentObject private var store: GameStore
    @Environment(\.dismiss) private var dismiss
    let move: Move

    var body: some View {
        NavigationStack {
            VStack(spacing: 18) {
                Text("Promote into")
                    .font(.title2.weight(.bold))
                if let position = store.state {
                    HStack(spacing: 18) {
                        ForEach(move.promotionOptions ?? [], id: \.self) { typeID in
                            if let piece = position.pieceTypes[typeID],
                               let instance = position.pieces[move.pieceId] {
                                let teamIndex = position.variant.teams.firstIndex(where: { $0.id == instance.team }) ?? 0
                                Button {
                                    store.choosePromotion(typeID: typeID)
                                    dismiss()
                                } label: {
                                    VStack {
                                        PieceView(piece: piece, instance: nil, teamIndex: teamIndex, color: Color(hex: position.variant.teams[safe: teamIndex]?.color ?? "#ffffff"), size: 52)
                                        Text(piece.name)
                                            .font(.caption)
                                    }
                                    .padding(10)
                                    .background(Color.white.opacity(0.08), in: RoundedRectangle(cornerRadius: 12))
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                }
                Button("Cancel", role: .cancel) {
                    store.cancelPromotion()
                    dismiss()
                }
            }
            .padding()
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color(hex: "#17141b"))
            .foregroundStyle(.white)
        }
    }
}

private extension Array {
    subscript(safe index: Int) -> Element? {
        indices.contains(index) ? self[index] : nil
    }
}
