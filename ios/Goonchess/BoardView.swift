import SwiftUI

struct BoardView: View {
    @EnvironmentObject private var store: GameStore
    let position: GameState

    private var lightSquare: Color { Color(hex: "#f0d9b5") }
    private var darkSquare: Color { Color(hex: "#b58863") }

    var body: some View {
        GeometryReader { geometry in
            let board = position.variant.board
            let cell = min(geometry.size.width / CGFloat(board.width), geometry.size.height / CGFloat(board.height))
            let width = cell * CGFloat(board.width)
            let height = cell * CGFloat(board.height)

            ZStack(alignment: .topLeading) {
                ForEach(0..<board.height, id: \.self) { y in
                    ForEach(0..<board.width, id: \.self) { x in
                        square(x: x, y: y, cell: cell)
                            .position(x: CGFloat(x) * cell + cell / 2, y: CGFloat(y) * cell + cell / 2)
                    }
                }
            }
            .frame(width: width, height: height)
            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: 10, style: .continuous)
                    .stroke(Color.black.opacity(0.45), lineWidth: 1)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .aspectRatio(1, contentMode: .fit)
    }

    @ViewBuilder
    private func square(x: Int, y: Int, cell: CGFloat) -> some View {
        let board = position.variant.board
        let tile = board.tiles[safe: y]?[safe: x]
        let point = Vec(x: x, y: y)
        let isSelected = store.selected == point
        let legal = store.legalMoves.first(where: { $0.finalTo == point })
        let lastMove = position.moveHistory.last?.move
        let isLast = lastMove?.finalTo == point || lastMove?.from == point
        let pieceID = position.board[safe: y]?[safe: x] ?? nil
        let instance = pieceID.flatMap { position.pieces[$0] }
        let piece = instance.flatMap { position.pieceTypes[$0.typeId] }
        let teamIndex = instance.flatMap { inst in position.variant.teams.firstIndex(where: { $0.id == inst.team }) } ?? 0
        let base = squareBaseColor(x: x, y: y, tile: tile)

        Button {
            store.selectSquare(x: x, y: y)
        } label: {
            ZStack {
                Rectangle()
                    .fill(base)

                terrainMark(tile: tile, cell: cell)

                if isLast {
                    Rectangle()
                        .fill(Color.yellow.opacity(0.32))
                }
                if isSelected {
                    Rectangle()
                        .strokeBorder(Color.blue, lineWidth: max(2, cell * 0.06))
                }

                if let piece, let instance {
                    PieceView(
                        piece: piece,
                        instance: instance,
                        teamIndex: teamIndex,
                        color: Color(hex: position.variant.teams[safe: teamIndex]?.color ?? "#222222"),
                        size: cell * 0.82
                    )
                    .opacity(instance.staggered == true ? 0.55 : 1)
                }

                if let legal {
                    if legal.capturedId != nil {
                        Circle()
                            .stroke(Color.red.opacity(0.82), lineWidth: max(2, cell * 0.055))
                            .padding(cell * 0.1)
                    } else {
                        Circle()
                            .fill(Color.black.opacity(0.28))
                            .frame(width: cell * 0.22, height: cell * 0.22)
                    }
                }

                if x == 0 {
                    Text("\(board.height - y)")
                        .font(.system(size: max(7, cell * 0.16), weight: .bold))
                        .foregroundStyle((x + y) % 2 == 0 ? darkSquare : lightSquare)
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                        .padding(2)
                }
                if y == board.height - 1 {
                    Text(String(Character(UnicodeScalar(97 + x)!)))
                        .font(.system(size: max(7, cell * 0.16), weight: .bold))
                        .foregroundStyle((x + y) % 2 == 0 ? darkSquare : lightSquare)
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomTrailing)
                        .padding(2)
                }
            }
            .frame(width: cell, height: cell)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private func squareBaseColor(x: Int, y: Int, tile: Tile?) -> Color {
        guard let tile else { return Color(hex: "#181418") }
        switch tile.terrain {
        case .void: return Color(hex: "#181418")
        case .wall: return Color(hex: "#37343b")
        case .normal, .portal, .oneway:
            return (x + y) % 2 == 0 ? lightSquare : darkSquare
        }
    }

    @ViewBuilder
    private func terrainMark(tile: Tile?, cell: CGFloat) -> some View {
        switch tile?.terrain {
        case .portal:
            Circle()
                .stroke(Color.purple.opacity(0.8), lineWidth: max(1.5, cell * 0.045))
                .frame(width: cell * 0.48, height: cell * 0.48)
        case .oneway:
            Image(systemName: "arrow.right.circle")
                .font(.system(size: cell * 0.38, weight: .bold))
                .foregroundStyle(Color.purple.opacity(0.72))
        case .wall:
            Image(systemName: "xmark")
                .font(.system(size: cell * 0.32, weight: .black))
                .foregroundStyle(.white.opacity(0.22))
        case .void:
            Rectangle()
                .stroke(Color.purple.opacity(0.2), lineWidth: 1)
        default:
            EmptyView()
        }
    }
}

private extension Array {
    subscript(safe index: Int) -> Element? {
        indices.contains(index) ? self[index] : nil
    }
}
