import SwiftUI

extension Color {
    init(hex: String) {
        var value = hex.trimmingCharacters(in: .whitespacesAndNewlines)
        if value.hasPrefix("#") { value.removeFirst() }
        var rgba: UInt64 = 0
        Scanner(string: value).scanHexInt64(&rgba)
        let red: Double
        let green: Double
        let blue: Double
        let alpha: Double
        switch value.count {
        case 6:
            red = Double((rgba >> 16) & 0xff) / 255
            green = Double((rgba >> 8) & 0xff) / 255
            blue = Double(rgba & 0xff) / 255
            alpha = 1
        case 8:
            red = Double((rgba >> 24) & 0xff) / 255
            green = Double((rgba >> 16) & 0xff) / 255
            blue = Double((rgba >> 8) & 0xff) / 255
            alpha = Double(rgba & 0xff) / 255
        default:
            red = 1
            green = 1
            blue = 1
            alpha = 1
        }
        self.init(.sRGB, red: red, green: green, blue: blue, opacity: alpha)
    }
}

enum PieceVisuals {
    static func glyph(icon: PieceIcon, teamIndex: Int, symbol: String) -> String {
        if icon == .custom { return String(symbol.prefix(1)).uppercased() }
        let white = teamIndex == 0
        switch icon {
        case .king: return white ? "♔" : "♚"
        case .queen: return white ? "♕" : "♛"
        case .rook: return white ? "♖" : "♜"
        case .bishop: return white ? "♗" : "♝"
        case .knight: return white ? "♘" : "♞"
        case .pawn: return white ? "♙" : "♟"
        case .custom: return String(symbol.prefix(1)).uppercased()
        }
    }

    static func shapeGlyph(_ shape: String, teamIndex: Int) -> String {
        let white = teamIndex == 0
        switch shape {
        case "king": return white ? "♔" : "♚"
        case "queen": return white ? "♕" : "♛"
        case "rook": return white ? "♖" : "♜"
        case "bishop": return white ? "♗" : "♝"
        case "knight": return white ? "♘" : "♞"
        default: return white ? "♙" : "♟"
        }
    }
}

struct PieceView: View {
    let piece: PieceType
    let instance: PieceInstance?
    let teamIndex: Int
    let color: Color
    var size: CGFloat = 34

    var body: some View {
        ZStack {
            if let art = piece.art, !art.isEmpty {
                ZStack {
                    ForEach(Array(art.enumerated()), id: \.offset) { _, layer in
                        Text(PieceVisuals.shapeGlyph(layer.shape, teamIndex: teamIndex))
                            .font(.system(size: size * 0.72 * layer.scale))
                            .offset(x: CGFloat(layer.x - 22.5) * size / 90, y: CGFloat(layer.y - 22.5) * size / 90)
                    }
                }
            } else {
                Text(PieceVisuals.glyph(icon: piece.icon, teamIndex: teamIndex, symbol: piece.symbol))
                    .font(.system(size: size * 0.82))
            }
        }
        .foregroundStyle(color)
        .shadow(color: teamIndex == 0 ? .black.opacity(0.7) : .white.opacity(0.35), radius: 0.7, x: 0, y: 0)
        .rotationEffect(.degrees(Double(instance?.orientation ?? 0) * 45))
        .overlay(alignment: .bottomTrailing) {
            if let lives = instance?.lives ?? piece.lives, lives > 1 {
                Text("\(lives)")
                    .font(.system(size: max(9, size * 0.25), weight: .black))
                    .foregroundStyle(.white)
                    .padding(2)
                    .background(.red, in: Circle())
                    .offset(x: 3, y: 3)
            }
        }
        .accessibilityLabel(piece.name)
    }
}
