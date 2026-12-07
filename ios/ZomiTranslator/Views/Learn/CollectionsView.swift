import SwiftUI

/// The person's word lists, synced to every device they sign in on.
struct CollectionsView: View {
    @Environment(ThemeManager.self) private var theme
    @Environment(CollectionsStore.self) private var store
    @Environment(AuthManager.self) private var auth
    @State private var editor: ListEditorTarget?
    @State private var confirmDelete: WordCollection?

    private var colors: ThemeColors { theme.colors }

    var body: some View {
        ZStack {
            AppBackground(colors: colors, isDark: true)
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    Text(auth.isSignedIn
                         ? L("Your lists sync to every device you sign in on.")
                         : L("Saved on this phone. Sign in to keep them on all your devices."))
                        .scaledFont(size: 13)
                        .foregroundStyle(colors.textSecondary)

                    if store.lists.isEmpty {
                        empty
                    } else {
                        ForEach(store.lists) { list in
                            NavigationLink(value: LearnRoute.collection(list.id)) {
                                row(list)
                            }
                            .buttonStyle(PressableButtonStyle())
                            .contextMenu {
                                Button(L("Rename"), systemImage: "pencil") { editor = .edit(list) }
                                Button(L("Delete list"), systemImage: "trash", role: .destructive) { confirmDelete = list }
                            }
                        }
                    }
                }
                .padding(20)
                .frame(maxWidth: 640)
                .frame(maxWidth: .infinity)
            }
        }
        .navigationTitle(L("My word lists"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button {
                    Haptics.light()
                    editor = .new
                } label: {
                    Label(L("New list"), systemImage: "plus")
                }
                .disabled(store.lists.count >= CollectionsRules.maxLists)
            }
        }
        .sheet(item: $editor) { target in
            ListEditorSheet(target: target)
        }
        .confirmationDialog(L("Delete this list?"), isPresented: Binding(get: { confirmDelete != nil }, set: { if !$0 { confirmDelete = nil } }), titleVisibility: .visible, presenting: confirmDelete) { list in
            Button(L("Delete list"), role: .destructive) {
                Haptics.warning()
                store.delete(list.id)
            }
        } message: { list in
            Text(String(format: L("“%@” and its %d words will be removed from all your devices."), list.name, list.list.count))
        }
    }

    private var empty: some View {
        VStack(spacing: 12) {
            Image(systemName: "bookmark.square.fill")
                .font(.system(size: 44))
                .foregroundStyle(colors.primary)
            Text(L("No word lists yet"))
                .scaledFont(size: 17, weight: .semibold)
                .foregroundStyle(colors.text)
            Text(L("Tap Save on any translation or dictionary word to start a list."))
                .scaledFont(size: 15)
                .foregroundStyle(colors.textSecondary)
                .multilineTextAlignment(.center)
            LearnPrimaryButton(title: L("New list"), symbol: "plus", tint: colors.primary) { editor = .new }
                .padding(.top, 6)
        }
        .padding(24)
        .frame(maxWidth: .infinity)
        .background(colors.glass, in: .rect(cornerRadius: 20))
    }

    private func row(_ list: WordCollection) -> some View {
        let tint = Color(hexString: list.color)
        return HStack(spacing: 14) {
            RoundedRectangle(cornerRadius: 12)
                .fill(tint.opacity(0.18))
                .frame(width: 44, height: 44)
                .overlay(Image(systemName: "list.bullet").foregroundStyle(tint))
            VStack(alignment: .leading, spacing: 3) {
                Text(list.name)
                    .scaledFont(size: 16, weight: .semibold)
                    .foregroundStyle(colors.text)
                    .lineLimit(1)
                Text(String(format: L("%d words"), list.list.count))
                    .scaledFont(size: 13)
                    .foregroundStyle(colors.textSecondary)
            }
            Spacer()
            Image(systemName: "chevron.right")
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(colors.textMuted)
        }
        .padding(14)
        .background(colors.glass, in: .rect(cornerRadius: 18))
        .overlay(RoundedRectangle(cornerRadius: 18).stroke(colors.glassBorder, lineWidth: 1))
    }
}

/// One list: practise, export, and remove words with a swipe.
struct CollectionDetailView: View {
    let listId: String

    @Environment(ThemeManager.self) private var theme
    @Environment(CollectionsStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var editor: ListEditorTarget?
    @State private var exportJob: ExportJobItem?
    @State private var practising = false
    @State private var practiceCards: [StudyCard] = []

    private var colors: ThemeColors { theme.colors }

    var body: some View {
        ZStack {
            AppBackground(colors: colors, isDark: true)
            if let list = store.list(listId) {
                content(list)
            } else {
                Text(L("This list was deleted."))
                    .scaledFont(size: 15)
                    .foregroundStyle(colors.textSecondary)
            }
        }
        .navigationTitle(store.list(listId)?.name ?? L("My word lists"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if let list = store.list(listId) {
                ToolbarItem(placement: .primaryAction) {
                    Menu {
                        Button(L("Rename"), systemImage: "pencil") { editor = .edit(list) }
                        Button(L("Export"), systemImage: "square.and.arrow.up") { export(list) }
                            .disabled(list.list.isEmpty)
                        Button(L("Delete list"), systemImage: "trash", role: .destructive) {
                            Haptics.warning()
                            store.delete(list.id)
                            dismiss()
                        }
                    } label: {
                        Label(L("More"), systemImage: "ellipsis.circle")
                    }
                }
            }
        }
        .sheet(item: $editor) { ListEditorSheet(target: $0) }
        .sheet(item: $exportJob) { ExportSheet(job: $0.job) }
        .fullScreenCover(isPresented: $practising) {
            NavigationStack {
                CardDeckView(
                    title: store.list(listId)?.name ?? "",
                    cards: practiceCards,
                    tint: Color(hexString: store.list(listId)?.color ?? "#00F0FF"),
                    onAnswer: { _, _ in },
                    restart: { practiceCards = practiceCards.shuffled() }
                )
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button(L("Close")) { practising = false }
                    }
                }
            }
            .environment(theme)
        }
    }

    private func content(_ list: WordCollection) -> some View {
        let tint = Color(hexString: list.color)
        return List {
            Section {
                HStack(spacing: 12) {
                    Button {
                        guard !list.list.isEmpty else { return }
                        Haptics.medium()
                        practiceCards = list.list.shuffled().map { StudyCard(id: $0.id, front: $0.front, back: $0.back) }
                        practising = true
                    } label: {
                        Label(L("Practise"), systemImage: "rectangle.on.rectangle.angled")
                            .scaledFont(size: 16, weight: .semibold)
                            .foregroundStyle(ThemeColors.current.onPrimary)
                            .frame(maxWidth: .infinity, minHeight: 50)
                            .background(tint, in: .rect(cornerRadius: 14))
                    }
                    .buttonStyle(PressableButtonStyle())
                    .disabled(list.list.isEmpty)
                    .opacity(list.list.isEmpty ? 0.5 : 1)

                    Button {
                        export(list)
                    } label: {
                        Label(L("Export"), systemImage: "square.and.arrow.up")
                            .scaledFont(size: 16, weight: .semibold)
                            .foregroundStyle(colors.text)
                            .frame(maxWidth: .infinity, minHeight: 50)
                            .background(colors.glass, in: .rect(cornerRadius: 14))
                            .overlay(RoundedRectangle(cornerRadius: 14).stroke(colors.glassBorder, lineWidth: 1))
                    }
                    .buttonStyle(PressableButtonStyle())
                    .disabled(list.list.isEmpty)
                    .opacity(list.list.isEmpty ? 0.5 : 1)
                }
                .listRowBackground(Color.clear)
                .listRowSeparator(.hidden)
            } footer: {
                Text(String(format: L("%d words"), list.list.count))
                    .scaledFont(size: 13)
                    .foregroundStyle(colors.textMuted)
            }

            if list.list.isEmpty {
                Text(L("Tap Save on any translation or dictionary word to add it here."))
                    .scaledFont(size: 15)
                    .foregroundStyle(colors.textSecondary)
                    .listRowBackground(Color.clear)
            }

            ForEach(list.list) { item in
                VStack(alignment: .leading, spacing: 6) {
                    Text(item.front)
                        .scaledFont(size: 17, weight: .medium)
                        .foregroundStyle(colors.text)
                    Text(item.back)
                        .scaledFont(size: 15)
                        .foregroundStyle(colors.textSecondary)
                    SourceBadge(source: item.resultSource)
                }
                .padding(.vertical, 6)
                .listRowBackground(colors.glass)
                .swipeActions(edge: .trailing) {
                    Button(L("Remove"), systemImage: "trash", role: .destructive) {
                        Haptics.light()
                        store.removeItem(item.id, from: list.id)
                    }
                }
                .contextMenu {
                    Button(L("Hear English"), systemImage: "speaker.wave.2") {
                        Speaker.speakEnglish(item.from == "english" ? item.front : item.back)
                    }
                    Button(L("Copy"), systemImage: "doc.on.doc") {
                        UIPasteboard.general.string = "\(item.front)\n\(item.back)"
                    }
                    Button(L("Remove"), systemImage: "trash", role: .destructive) {
                        store.removeItem(item.id, from: list.id)
                    }
                }
            }
        }
        .scrollContentBackground(.hidden)
        .listStyle(.insetGrouped)
    }

    private func export(_ list: WordCollection) {
        Haptics.light()
        let rows = list.list.map {
            ExportRow(front: $0.front, back: $0.back, from: $0.from, to: $0.to, source: ExportRowSource($0.resultSource),
                      at: Date(timeIntervalSince1970: Double($0.addedAt) / 1000))
        }
        exportJob = ExportJobItem(job: ExportJob(kind: .collection, title: list.name, rows: rows))
    }
}

// MARK: Create / rename

enum ListEditorTarget: Identifiable {
    case new
    case edit(WordCollection)

    var id: String {
        switch self {
        case .new: "new"
        case .edit(let c): c.id
        }
    }
}

struct ListEditorSheet: View {
    let target: ListEditorTarget
    var onCreate: ((String) -> Void)? = nil

    @Environment(ThemeManager.self) private var theme
    @Environment(CollectionsStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var color = CollectionsRules.colors[0]
    @FocusState private var focused: Bool

    private var colors: ThemeColors { theme.colors }

    var body: some View {
        NavigationStack {
            ZStack {
                AppBackground(colors: colors, isDark: true)
                VStack(alignment: .leading, spacing: 18) {
                    TextField(L("List name"), text: $name)
                        .scaledFont(size: 18)
                        .foregroundStyle(colors.text)
                        .padding(.horizontal, 14)
                        .frame(minHeight: 50)
                        .background(colors.glass, in: .rect(cornerRadius: 14))
                        .overlay(RoundedRectangle(cornerRadius: 14).stroke(colors.glassBorder, lineWidth: 1))
                        .focused($focused)
                        .submitLabel(.done)
                        .onSubmit(save)
                    Text(L("Colour"))
                        .scaledFont(size: 13, weight: .medium)
                        .foregroundStyle(colors.textSecondary)
                    HStack(spacing: 12) {
                        ForEach(CollectionsRules.colors, id: \.self) { hex in
                            Button {
                                Haptics.selection()
                                color = hex
                            } label: {
                                Circle()
                                    .fill(Color(hexString: hex))
                                    .frame(width: 36, height: 36)
                                    .overlay(Circle().stroke(colors.text, lineWidth: color == hex ? 3 : 0).padding(-4))
                                    .frame(width: 44, height: 44)
                            }
                            .buttonStyle(PressableButtonStyle())
                            .accessibilityLabel(L("Colour"))
                            .accessibilityAddTraits(color == hex ? .isSelected : [])
                        }
                    }
                    Spacer()
                }
                .padding(20)
            }
            .navigationTitle(isNew ? L("New list") : L("Rename"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(L("Cancel")) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(L("Save"), action: save)
                        .disabled(name.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
        }
        .presentationDetents([.medium])
        .onAppear {
            if case .edit(let c) = target {
                name = c.name
                color = c.color
            } else {
                color = CollectionsRules.colors[store.lists.count % CollectionsRules.colors.count]
            }
            focused = true
        }
    }

    private var isNew: Bool {
        if case .new = target { return true }
        return false
    }

    private func save() {
        let trimmed = name.trimmingCharacters(in: .whitespaces)
        guard !trimmed.isEmpty else { return }
        switch target {
        case .new:
            if let id = store.create(name: trimmed, color: color) { onCreate?(id) }
        case .edit(let c):
            store.rename(c.id, name: trimmed, color: color)
        }
        Haptics.success()
        dismiss()
    }
}

// MARK: Save to a list

struct SaveToCollectionSheet: View {
    let item: CollectionsStore.NewItem

    @Environment(ThemeManager.self) private var theme
    @Environment(CollectionsStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var message: String?
    @State private var creating = false
    @State private var createdId: String?

    private var colors: ThemeColors { theme.colors }

    var body: some View {
        NavigationStack {
            ZStack {
                AppBackground(colors: colors, isDark: true)
                ScrollView {
                    VStack(alignment: .leading, spacing: 12) {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(item.front)
                                .scaledFont(size: 17, weight: .medium)
                                .foregroundStyle(colors.text)
                                .lineLimit(3)
                            Text(item.back)
                                .scaledFont(size: 15)
                                .foregroundStyle(colors.textSecondary)
                                .lineLimit(3)
                            SourceBadge(source: item.source)
                        }
                        .padding(14)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(colors.glass, in: .rect(cornerRadius: 16))

                        if let message {
                            Text(message)
                                .scaledFont(size: 13, weight: .medium)
                                .foregroundStyle(colors.warning)
                        }

                        Text(L("Choose a list"))
                            .scaledFont(size: 13, weight: .medium)
                            .foregroundStyle(colors.textSecondary)
                            .padding(.top, 4)

                        ForEach(store.lists) { list in
                            let has = store.contains(front: item.front, from: item.from, in: list.id)
                            Button {
                                add(to: list.id)
                            } label: {
                                HStack(spacing: 12) {
                                    Circle().fill(Color(hexString: list.color)).frame(width: 14, height: 14)
                                    Text(list.name)
                                        .scaledFont(size: 16, weight: .medium)
                                        .foregroundStyle(colors.text)
                                    Spacer()
                                    if has {
                                        Image(systemName: "checkmark.circle.fill").foregroundStyle(colors.success)
                                    } else {
                                        Text("\(list.list.count)")
                                            .scaledFont(size: 13)
                                            .foregroundStyle(colors.textMuted)
                                    }
                                }
                                .padding(.horizontal, 14)
                                .frame(minHeight: 52)
                                .background(colors.glass, in: .rect(cornerRadius: 14))
                                .overlay(RoundedRectangle(cornerRadius: 14).stroke(colors.glassBorder, lineWidth: 1))
                            }
                            .buttonStyle(PressableButtonStyle())
                        }

                        Button {
                            Haptics.light()
                            // First save goes straight into "My words".
                            if store.lists.isEmpty { add(to: nil) } else { creating = true }
                        } label: {
                            Label(store.lists.isEmpty ? L("Save to “My words”") : L("New list"), systemImage: "plus")
                                .scaledFont(size: 16, weight: .semibold)
                                .foregroundStyle(colors.primary)
                                .frame(maxWidth: .infinity, minHeight: 50)
                                .background(colors.glassCyan, in: .rect(cornerRadius: 14))
                                .overlay(RoundedRectangle(cornerRadius: 14).stroke(colors.glassCyanBorder, lineWidth: 1))
                        }
                        .buttonStyle(PressableButtonStyle())
                        .disabled(store.lists.count >= CollectionsRules.maxLists)
                    }
                    .padding(20)
                }
            }
            .navigationTitle(L("Save to a list"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(L("Cancel")) { dismiss() }
                }
            }
            .sheet(isPresented: $creating, onDismiss: {
                if let id = createdId {
                    createdId = nil
                    add(to: id)
                }
            }) {
                ListEditorSheet(target: .new) { id in createdId = id }
            }
        }
        .presentationDetents([.medium, .large])
    }

    private func add(to listId: String?) {
        switch store.add(item, to: listId) {
        case .added:
            Haptics.success()
            dismiss()
        case .exists:
            Haptics.warning()
            message = L("Already in this list.")
        case .full:
            Haptics.error()
            message = L("This list is full. Make a new list or remove some words.")
        }
    }
}
