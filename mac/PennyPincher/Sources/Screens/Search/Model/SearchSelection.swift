import Foundation

/// What is picked in the results: entries kept across pages, or every entry the
/// search matches ("Select all N matching"; `kinds` is what its filter can
/// match, so the edit sheet knows whether the selection is mixed). Port of web's `selection.ts`.
struct SearchSelection: Equatable, Sendable {
    /// The most entries of one kind a request may name.
    static let maxPerKind = 1_000
    /// The most entries a filter edit may change.
    static let maxMatching = 20_000

    enum Mode: Equatable, Sendable {
        case entries(Set<SearchRef>)
        case matching(filter: SearchFilter, count: Int, kinds: [SearchKind])
    }

    private(set) var mode = Mode.entries([])

    static let empty = SearchSelection()

    var count: Int {
        switch mode {
        case .entries(let refs): refs.count
        case .matching(_, let count, _): count
        }
    }

    var isEmpty: Bool { count == 0 }
    var isAllMatching: Bool { if case .matching = mode { true } else { false } }

    /// Tells whether an entry is picked.
    /// - Parameter ref: The entry.
    /// - Returns: Always true while every matching entry is selected.
    func contains(_ ref: SearchRef) -> Bool {
        switch mode {
        case .entries(let refs): refs.contains(ref)
        case .matching: true
        }
    }

    /// The kinds of entry picked.
    var kinds: [SearchKind] {
        switch mode {
        case .entries(let refs): SearchKind.allCases.filter { kind in refs.contains { $0.kind == kind } }
        case .matching(_, _, let kinds): kinds
        }
    }

    /// Expenses and income together: only Date and Note can change.
    var isMixed: Bool { kinds.count > 1 }

    /// The chosen entries, expenses first, then in id order (stable for requests and tests).
    var refs: [SearchRef] {
        guard case .entries(let refs) = mode else { return [] }
        return refs.sorted { $0.kind == $1.kind ? $0.id < $1.id : $0.kind.rawValue < $1.kind.rawValue }
    }

    /// Counts the chosen entries of one kind.
    /// - Parameter kind: Expense or income.
    /// - Returns: The number chosen; 0 while every matching entry is selected.
    private func perKind(_ kind: SearchKind) -> Int {
        guard case .entries(let refs) = mode else { return 0 }
        return refs.filter { $0.kind == kind }.count
    }

    /// Picks or unpicks one entry. Returns false when a pick is refused because 1,000 of that kind are already chosen.
    /// - Parameter ref: The entry. Nothing changes while every matching entry is selected.
    /// - Returns: False when the pick was refused.
    @discardableResult
    mutating func toggle(_ ref: SearchRef) -> Bool {
        guard case .entries(var refs) = mode else { return true }
        if refs.contains(ref) {
            refs.remove(ref)
        } else {
            guard perKind(ref.kind) < Self.maxPerKind else { return false }
            refs.insert(ref)
        }
        mode = .entries(refs)
        return true
    }

    /// Picks every entry on the page, or unpicks them when all are picked already.
    /// Returns false when some could not be picked because of the 1,000 limit.
    /// - Parameter page: The entries on the page.
    /// - Returns: False when some were left out.
    @discardableResult
    mutating func togglePage(_ page: [SearchRef]) -> Bool {
        var refs: Set<SearchRef>
        if case .entries(let current) = mode { refs = current } else { refs = [] }
        let all = !page.isEmpty && page.allSatisfy(refs.contains)
        var complete = true
        for ref in page {
            if all {
                refs.remove(ref)
            } else if !refs.contains(ref) {
                if refs.filter({ $0.kind == ref.kind }).count < Self.maxPerKind { refs.insert(ref) } else { complete = false }
            }
        }
        mode = .entries(refs)
        return complete
    }

    /// Unchecking one entry leaves "all matching": fall back to the loaded entries minus that one.
    /// - Parameter loaded: The loaded entries; at most 1,000 of each kind are kept.
    mutating func leaveAllMatching(keeping loaded: [SearchRef]) {
        guard isAllMatching else { return }
        var refs = Set<SearchRef>()
        for ref in loaded where refs.filter({ $0.kind == ref.kind }).count < Self.maxPerKind { refs.insert(ref) }
        mode = .entries(refs)
    }

    /// Selects every entry the search matches, on every page.
    /// - Parameters:
    ///   - filter: The search.
    ///   - count: How many entries it matches.
    ///   - kinds: The kinds of entry it can match.
    mutating func selectAllMatching(filter: SearchFilter, count: Int, kinds: [SearchKind]) {
        mode = .matching(filter: filter, count: count, kinds: kinds)
    }

    /// Selects nothing.
    mutating func clear() { mode = .entries([]) }

    /// The `target` of a bulk edit request.
    var target: BulkEditTarget {
        switch mode {
        case .entries: .entries(refs)
        case .matching(let filter, _, _): .filter(filter)
        }
    }
}
