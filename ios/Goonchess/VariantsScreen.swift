import SwiftUI

struct VariantsScreen: View {
    @EnvironmentObject private var store: GameStore
    @State private var error: String?

    var body: some View {
        NavigationStack {
            List {
                Section("Built-in variants") {
                    ForEach(store.templates) { template in
                        Button {
                            start(templateID: template.id)
                        } label: {
                            VariantRow(
                                title: template.name,
                                subtitle: template.description,
                                systemImage: "checkerboard.rectangle",
                                active: store.state?.variant.name == template.name
                            )
                        }
                    }
                }

                if !store.customVariants.isEmpty {
                    Section("Your variants") {
                        ForEach(store.customVariants, id: \.id) { variant in
                            Button {
                                startCustom(variant)
                            } label: {
                                VariantRow(
                                    title: variant.name,
                                    subtitle: "\(variant.board.width)×\(variant.board.height) · \(variant.pieceTypes.count) piece types",
                                    systemImage: "hammer",
                                    active: store.state?.variant.id == variant.id
                                )
                            }
                            .swipeActions {
                                Button("Delete", role: .destructive) {
                                    store.deleteCustomVariant(id: variant.id)
                                }
                            }
                        }
                    }
                }
            }
            .navigationTitle("Variants")
            .alert("Could not start game", isPresented: Binding(get: { error != nil }, set: { if !$0 { error = nil } })) {
                Button("OK") { error = nil }
            } message: {
                Text(error ?? "")
            }
        }
    }

    private func start(templateID: String) {
        do { try store.newGame(templateID: templateID) } catch { self.error = error.localizedDescription }
    }

    private func startCustom(_ variant: Variant) {
        do { try store.newCustomGame(variant: variant) } catch { self.error = error.localizedDescription }
    }
}

struct VariantRow: View {
    let title: String
    let subtitle: String
    let systemImage: String
    let active: Bool

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: systemImage)
                .font(.title3)
                .foregroundStyle(.tint)
                .frame(width: 28)
            VStack(alignment: .leading, spacing: 3) {
                Text(title)
                    .font(.headline)
                Text(subtitle)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .lineLimit(2)
            }
            Spacer()
            if active {
                Image(systemName: "checkmark.circle.fill")
                    .foregroundStyle(.green)
            }
        }
        .padding(.vertical, 3)
    }
}
