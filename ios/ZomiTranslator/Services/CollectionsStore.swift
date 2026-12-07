import Foundation

/// The person's own word lists, saved on this phone and merged with the
/// account when signed in (pulled once per sign-in, pushed ~2s after a change).
/// Same rules as the other apps (`CollectionsRules`).
@Observable
final class CollectionsStore {
    private(set) var data: CollectionsData = .empty

    @ObservationIgnored private weak var auth: AuthManager?
    @ObservationIgnored private var pushTask: Task<Void, Never>?
    @ObservationIgnored private var pulledFor: String?
    @ObservationIgnored private var dirty = false

    private static let fileName = "collections-v1.json"

    enum AddResult { case added, exists, full }

    struct NewItem {
        var front: String
        var back: String
        var from: String
        var to: String
        var source: ResultSource
    }

    init() {
        data = CollectionsRules.sanitize(AccountData.readJSON(Self.fileName))
    }

    func attach(auth: AuthManager) {
        self.auth = auth
    }

    var lists: [WordCollection] { CollectionsRules.live(data) }
    var totalWords: Int { lists.reduce(0) { $0 + $1.list.count } }

    func list(_ id: String) -> WordCollection? {
        guard let c = data.collections[id], !c.isDeleted else { return nil }
        return c
    }

    // MARK: Actions

    @discardableResult
    func create(name: String, color: String? = nil) -> String? {
        guard lists.count < CollectionsRules.maxLists else { return nil }
        let id = CollectionsRules.newId()
        let now = CollectionsRules.nowMs()
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let pick = color ?? CollectionsRules.colors[lists.count % CollectionsRules.colors.count]
        update { d in
            var d = d
            d.collections[id] = WordCollection(
                id: id, name: trimmed.isEmpty ? CollectionsRules.defaultName : String(trimmed.prefix(40)),
                color: pick, createdAt: now, updatedAt: now, deleted: nil, items: [:]
            )
            return d
        }
        return id
    }

    func rename(_ id: String, name: String, color: String) {
        update { d in
            var d = d
            guard var c = d.collections[id], !c.isDeleted else { return d }
            let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
            c.name = trimmed.isEmpty ? c.name : String(trimmed.prefix(40))
            c.color = color
            c.updatedAt = CollectionsRules.nowMs()
            d.collections[id] = c
            return d
        }
    }

    func delete(_ id: String) {
        update { d in
            var d = d
            guard var c = d.collections[id] else { return d }
            c.deleted = true
            c.items = [:]
            c.updatedAt = CollectionsRules.nowMs()
            d.collections[id] = c
            return d
        }
    }

    func removeItem(_ itemId: String, from listId: String) {
        update { d in
            var d = d
            guard var c = d.collections[listId], var it = c.items[itemId] else { return d }
            let now = CollectionsRules.nowMs()
            it.deleted = true
            it.front = ""
            it.back = ""
            it.updatedAt = now
            c.items[itemId] = it
            c.updatedAt = now
            d.collections[listId] = c
            return d
        }
    }

    func contains(front: String, from: String, in listId: String) -> Bool {
        guard let c = list(listId) else { return false }
        let key = front.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return c.list.contains { $0.front.lowercased() == key && $0.from == from }
    }

    /// Adds a word; creates "My words" first when there is no list yet.
    func add(_ item: NewItem, to listId: String?) -> AddResult {
        let target: String
        if let listId, list(listId) != nil {
            target = listId
        } else if let first = lists.first {
            target = first.id
        } else if let made = create(name: CollectionsRules.defaultName) {
            target = made
        } else {
            return .full
        }
        guard let c = list(target) else { return .full }
        if contains(front: item.front, from: item.from, in: target) { return .exists }
        if c.list.count >= CollectionsRules.maxItemsPerList || totalWords >= CollectionsRules.maxItemsTotal { return .full }
        let now = CollectionsRules.nowMs()
        let id = CollectionsRules.newId()
        let source: String = switch item.source {
        case .verified: "verified"
        case .offline: "offline"
        case .ai: "ai"
        }
        update { d in
            var d = d
            guard var col = d.collections[target] else { return d }
            col.items[id] = CollectionItem(
                id: id,
                front: String(item.front.trimmingCharacters(in: .whitespacesAndNewlines).prefix(400)),
                back: String(item.back.trimmingCharacters(in: .whitespacesAndNewlines).prefix(400)),
                from: item.from, to: item.to, source: source,
                addedAt: now, updatedAt: now, deleted: nil
            )
            col.updatedAt = now
            d.collections[target] = col
            return d
        }
        return .added
    }

    private func update(_ fn: (CollectionsData) -> CollectionsData) {
        dirty = true
        apply(CollectionsRules.sanitize(fn(data)))
    }

    private func apply(_ next: CollectionsData) {
        data = next
        AccountData.write(data, to: Self.fileName)
        if dirty { schedulePush() }
    }

    // MARK: Sync

    func syncOnSignIn() async {
        guard !ScreenshotDemo.isActive, let auth, let userId = auth.user?.id else {
            if auth?.user == nil { pulledFor = nil }
            return
        }
        guard pulledFor != userId, let token = await auth.getAccessToken() else { return }
        pulledFor = userId
        guard let saved = await AccountData.send("GET", path: "/collections", token: token, field: "data") else {
            pulledFor = nil
            return
        }
        dirty = true
        apply(CollectionsRules.merge(data, CollectionsRules.sanitize(saved)))
    }

    private func schedulePush() {
        guard auth?.isSignedIn == true, !ScreenshotDemo.isActive else { return }
        pushTask?.cancel()
        pushTask = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(2000))
            guard !Task.isCancelled, let self, let auth = self.auth, let token = await auth.getAccessToken() else { return }
            guard let body = CollectionsRules.jsonObject(self.data),
                  let merged = await AccountData.send("PUT", path: "/collections", token: token, field: "data", body: body) else { return }
            self.dirty = false
            self.apply(CollectionsRules.merge(self.data, CollectionsRules.sanitize(merged)))
        }
    }

    func signedOut() {
        pulledFor = nil
        pushTask?.cancel()
    }
}
