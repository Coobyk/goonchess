import SwiftUI

@main
struct GoonchessApp: App {
    @StateObject private var store = GameStore()

    var body: some Scene {
        WindowGroup {
            TabView {
                PlayScreen()
                    .tabItem { Label("Play", systemImage: "checkerboard.rectangle") }
                VariantsScreen()
                    .tabItem { Label("Variants", systemImage: "square.grid.2x2") }
                MakerScreen()
                    .tabItem { Label("Maker", systemImage: "hammer") }
                AboutScreen()
                    .tabItem { Label("About", systemImage: "info.circle") }
            }
            .environmentObject(store)
            .preferredColorScheme(.dark)
        }
    }
}

struct AboutScreen: View {
    var body: some View {
        NavigationStack {
            List {
                Section {
                    Text("Goonchess is a chess-variant maker and player. This iOS app uses the same rules engine as the web app, wrapped in a native SwiftUI interface.")
                        .foregroundStyle(.secondary)
                }
                Section("Included") {
                    Label("All built-in variant templates", systemImage: "square.grid.2x2")
                    Label("Exact local rules, including portals, explosions, crazyhouse, dice, random pieces and alternate win conditions", systemImage: "checklist")
                    Label("Casual, normal and strong offline bots", systemImage: "cpu")
                    Label("A native variant maker with terrain, armies, piece flags and custom movement presets", systemImage: "hammer")
                    Label("Automatic local persistence", systemImage: "internaldrive")
                }
                Section("Not in this first iOS port") {
                    Label("Online rooms and cloud sharing", systemImage: "wifi.slash")
                    Label("Puzzle, analysis, video export and archive features", systemImage: "chart.xyaxis.line")
                    Label("The full freeform piece-composer canvas", systemImage: "paintbrush")
                }
            }
            .navigationTitle("About Goonchess")
        }
    }
}
